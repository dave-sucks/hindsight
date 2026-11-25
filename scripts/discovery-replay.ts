/**
 * discovery-replay.ts — the Discovery agent for one analyst on a past
 * evening, writing nothing and sending nothing to the Writer.
 *
 *   npx tsx --env-file=.env.local scripts/discovery-replay.ts "PEAD Specialist" 2026-11-18 [inputs|dry] [LIVE|PAPER]
 *
 * - inputs (free): prints what the run would have been sent (its
 *   instructions and its first message) and what its screens return that
 *   evening. No model call.
 * - dry: runs the agent once on that evening, with the Writer's dispatch
 *   stood in (each brief is printed, nothing is sent) and no run saved.
 *
 * Nothing can be written, by construction:
 * - The database is opened read-only: DIRECT_URL (a session connection, not
 *   the shared pooler) with `default_transaction_read_only` set as the
 *   connection's startup option, so every transaction on it refuses a write.
 *   Nothing is SET on the shared pooler.
 * - The agent runs through runAgent with no run id: no ResearchRun, no
 *   thread, no request is kept.
 * - dispatch_thesis_research is replaced before the model sees its tools.
 *
 * The clock is pinned to the evening, 5:00 PM ET (the schedule's time), so
 * the screens read the calendar and the finished bars as they stood then.
 * What is not as it was: the analyst's book and history are today's.
 */
import type { ToolSet } from "ai";

const [name, day, mode = "inputs", book = "LIVE"] = process.argv.slice(2);
if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(day ?? "")) throw new Error('Usage: discovery-replay.ts "PEAD Specialist" 2026-11-18 [inputs|dry] [LIVE|PAPER]');

// Read-only before anything opens a connection.
const direct = process.env.DIRECT_URL;
if (!direct) throw new Error("DIRECT_URL is needed: the replay opens its own read-only session connection.");
const url = new URL(direct);
url.searchParams.set("options", "-c default_transaction_read_only=on");
process.env.DATABASE_URL = url.toString();

// 5:00 PM in New York that day (EST in late November: UTC−5).
const evening = new Date(`${day}T22:00:00Z`);
// The clock reads as that evening and keeps ticking from it; nothing else is faked.
const RealDate = Date;
const offset = evening.getTime() - RealDate.now();
class ThatEvening extends RealDate {
  constructor(...a: unknown[]) {
    if (a.length === 0) super(RealDate.now() + offset);
    else super(...(a as [string]));
  }
  static now() {
    return RealDate.now() + offset;
  }
}
globalThis.Date = ThatEvening as DateConstructor;

const dry = (real: ToolSet): ToolSet =>
  ({
    ...real,
    dispatch_thesis_research: {
      ...real.dispatch_thesis_research,
      execute: async (input: { ticker?: string; brief?: string }) => {
        const ticker = String(input.ticker ?? "").toUpperCase();
        console.log(`\n----- WOULD SEND $${ticker} -----\n${input.brief ?? JSON.stringify(input)}\n`);
        return { ok: true, ui: "tool-ui", summary: `Dry run: the brief on $${ticker} was recorded; nothing was sent to the Writer.`, data: { items: [] }, sources: [] };
      },
    },
  }) as ToolSet;

async function main() {
  const { prisma } = await import("@/lib/prisma");
  const ro = (await prisma.$queryRawUnsafe(`SHOW default_transaction_read_only`)) as Array<{ default_transaction_read_only: string }>;
  if (ro[0]?.default_transaction_read_only !== "on") throw new Error("The connection is not read-only; stopping before anything runs.");
  console.log(`Read-only connection: ${ro[0].default_transaction_read_only}. Evening: ${evening.toISOString()}.`);

  const { discoveryArgs } = await import("@/lib/agent/discovery/run");
  const { DISCOVERY } = await import("@/lib/agent/engine/agents/discovery");
  const { SCHEDULE } = await import("@/lib/agent/engine/schedule");
  const { buildAgentRequest } = await import("@/lib/agent/engine/build");
  const { runAgent } = await import("@/lib/agent/engine/run");

  const ac = await prisma.agentConfig.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true, userId: true, accountId: true } });
  if (!ac) throw new Error(`No analyst named ${name}.`);
  const environment = book === "PAPER" ? "PAPER" : "LIVE";
  const kickoff = SCHEDULE.find((s) => s.agent === "discovery")?.message;
  const args = await discoveryArgs({ userId: ac.userId, accountId: ac.accountId, environment, analystId: ac.id }, null, { now: evening, tools: dry });
  const input = { ...args.input, message: kickoff };

  if (mode === "inputs") {
    const request = await buildAgentRequest(DISCOVERY, input, { subject: args.subject, now: evening, agent: DISCOVERY.id, toolset: args.toolset });
    console.log("\n===== PARTS =====");
    for (const p of request.parts) console.log(`- ${p.where}: ${p.id} (${p.title})`);
    console.log("\n===== INSTRUCTIONS =====\n" + request.instructions);
    console.log("\n===== FIRST MESSAGE =====\n" + request.message);
    const screen = args.toolset.run_screen as unknown as { execute: (i: unknown, o: unknown) => Promise<{ ok: boolean; summary?: string; data?: { items?: Array<{ text: string; ticker?: string }> }; error?: string }> };
    for (const call of [{ setup: "PEAD" }, { setup: "EPISODIC_PIVOT" }, { setup: "MA_PULLBACK", scope: "reported" }]) {
      const out = await screen.execute(call, { toolCallId: "replay", messages: [] });
      console.log(`\n===== run_screen ${JSON.stringify(call)} =====`);
      if (!out.ok) console.log(`refused: ${out.error}`);
      for (const it of out.data?.items ?? []) console.log(it.ticker ? `- $${it.ticker}: ${it.text}` : it.text);
    }
    return;
  }

  const run = await runAgent(DISCOVERY, { ...args, input, runId: null });
  console.log("\n===== TOOL CALLS =====");
  for (const c of run.toolCalls) console.log(`- ${c.tool} ${c.tool === "dispatch_thesis_research" ? "(brief above)" : JSON.stringify(c.input)}`);
  console.log("\n===== WRITE-UP =====\n" + (run.text ?? `(none)${run.error ? ` — ${run.error}` : ""}`));
  console.log("\n===== TOKENS =====\n" + JSON.stringify(run.usage));
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
