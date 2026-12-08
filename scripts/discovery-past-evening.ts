/**
 * discovery-past-evening.ts — a discovery agent run on evenings already gone
 * (expert review 5.9-11), seeing only what was known each evening
 * (lib/agent/discovery/past-evening.ts), so its picks can be graded against
 * what happened next. Nothing is saved to the database and nothing is sent:
 * each run is a dry run on Trial, its picks written to --out.
 *
 *   npx tsx --env-file=.env.local scripts/discovery-past-evening.ts --analyst "PEAD Specialist" \
 *     --dates 2026-11-12,2026-11-19 [--agent discovery_earnings_winners] [--runs 2] [--env PAPER] \
 *     [--out <file.jsonl>] [--plan]
 *
 * --plan asks no model: for each evening it rebuilds the table and prints how
 * many stocks it holds and that day's reports that closed up and beat the
 * S&P, ranked by the market's reaction, so the evenings can be picked and the
 * cost said before any spend. Without it, each evening runs the agent --runs
 * times. The table needs that evening's prices and reports stored
 * (DailyPrice, ReportResult: the 5:30 PM market-prices job).
 */
import { appendFileSync } from "fs";
import { prisma } from "@/lib/prisma";
import { runAgent } from "@/lib/agent/engine/run";
import { discoveryArgs, type Pick } from "@/lib/agent/discovery/run";
import { DISCOVERY_AGENTS } from "@/lib/agent/discovery/agents";
import { eveningOf, pastEveningTools } from "@/lib/agent/discovery/past-evening";
import { SCHEDULE } from "@/lib/agent/engine/schedule";
import { screenRowsAsOf } from "@/lib/market-data/screen-table";
import { withCapsAndSectors } from "@/lib/agent/tools/screen-stocks";
import { runStockScreen } from "@/lib/discovery/stock-screen";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

async function main() {
  const name = arg("analyst");
  const dates = (arg("dates") ?? "").split(",").filter(Boolean);
  const agentId = arg("agent") ?? "discovery_earnings_winners";
  const runs = Number(arg("runs") ?? 2);
  const environment = arg("env") === "LIVE" ? "LIVE" : "PAPER";
  const out = arg("out");
  const plan = process.argv.includes("--plan");
  if (!name || dates.length === 0) throw new Error('Name the analyst and the evenings: --analyst "PEAD Specialist" --dates 2026-11-12,2026-11-19');
  const record = DISCOVERY_AGENTS.find((r) => r.id === agentId);
  if (!record) throw new Error(`No discovery agent ${agentId}: ${DISCOVERY_AGENTS.map((r) => r.id).join(", ")}.`);
  const ac = await prisma.agentConfig.findFirst({ where: { name: { equals: name, mode: "insensitive" } }, select: { id: true, userId: true, accountId: true } });
  if (!ac) throw new Error(`No analyst named ${name}.`);
  const symbols = (await prisma.stockListing.findMany({ select: { symbol: true } })).map((s) => s.symbol);
  const target = { userId: ac.userId, accountId: ac.accountId, environment, analystId: ac.id } as const;
  const message = SCHEDULE.find((s) => s.agent === record.id)?.message ?? null;

  for (const date of dates) {
    const table = await withCapsAndSectors(await screenRowsAsOf(date, symbols));
    const reacted = runStockScreen(table, {
      ranges: { sessions_since_report: { max: 0 }, report_day_move: { min: 0 }, report_day_vs_sp: { min: 0 } },
      booleans: {},
      fence: null,
      sort: { by: "report_reaction", direction: "desc" },
      limit: 15,
      today: date,
    });
    console.log(`\n===== ${date}: ${table.length} stocks; ${reacted.matched} reports traded that day closed up and beat the S&P =====`);
    for (const s of reacted.shown)
      console.log(`  $${s.ticker} reaction ${s.values.reportReaction} (vs S&P ${s.values.reportDayVsSpPct} pts, volume ${s.values.reportDayVolumeRatio}×, EPS surprise ${s.values.epsSurprisePct}%)`);
    if (plan) continue;

    for (let n = 1; n <= runs; n++) {
      const picks: Pick[] = [];
      const args = await discoveryArgs(record, target, null, {
        now: eveningOf(date),
        mode: "TRIAL",
        standIns: (ctx, real) => pastEveningTools(ctx, date, table, real),
        save: async (p) => void picks.push(p),
      });
      const run = await runAgent(record, { ...args, runId: null, input: { ...args.input, message } });
      console.log(`--- run ${n}: ${run.toolCalls.map((c) => c.tool).join(", ")}`);
      console.log(`picks: ${picks.map((p) => p.ticker).join(", ") || "none"}\n${run.text ?? "(no write-up)"}\ntokens ${JSON.stringify(run.usage)}`);
      if (out) appendFileSync(out, JSON.stringify({ agent: record.id, analyst: name, date, run: n, picks, writeUp: run.text, calls: run.toolCalls, usage: run.usage }) + "\n");
    }
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
