/**
 * yardstick-regrade.ts — score saved replays again with today's grader and
 * today's case labels, with no model call (docs/plans/AGENT_ENGINE.md, "The
 * yardstick"). A grader or a label fixed after a run is fixed for that run
 * too.
 *
 *   npx tsx scripts/yardstick-regrade.ts <written.jsonl> <out.jsonl>
 *
 * Each run's inputs are the ones scripts/hero-case.ts saved beside it
 * (inputs/<case>.txt); --inputs-only writes them for runs saved before it did.
 */
import { readFileSync, writeFileSync } from "fs";
import { dirname } from "path";
import { score, type Call, type Expect } from "@/lib/agent/yardstick/action";
import { grade } from "@/lib/agent/yardstick/grade";
import { inOldShape, thesesIn, todayWithNoteless, withTradeNotes } from "@/lib/agent/yardstick/old-shape";

const [written, out] = process.argv.slice(2);
if (!written || !out) throw new Error("usage: yardstick-regrade.ts <written.jsonl> <out.jsonl>");
const rows = readFileSync(written, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown> & { case: string; mode?: string; narration: string; calls: Array<{ tool: string; input: unknown }>; graded?: Call[]; gradeCalls?: Call[]; grades?: Record<string, unknown> });
const lines = rows.map((r) => {
  const c = JSON.parse(readFileSync(`scripts/hero-cases/${r.case}.json`, "utf8")) as { expect?: Expect; grade?: { playbooks?: string[] } };
  const saved = readFileSync(`${dirname(written)}/inputs/${r.case}.txt`, "utf8");
  // What the run's own live reads handed the model, saved with the run.
  const inputs = r.readShown ? `${saved}\n${JSON.stringify(r.readShown)}` : saved;
  const calls = r.calls.map((x) => ({ toolName: x.tool, input: x.input }));
  // Graded as the runner grades: the cases' old shape as the run saved it, and the run's own calls for a rule in today's names.
  // A trigger run's own stock is in its facts with its id, so the case's theses cover it.
  const run = { isChat: r.mode === "principal", theses: thesesIn(c) };
  const oldShape = withTradeNotes(r.graded ?? inOldShape(calls, run), calls, run);
  const verdict = score(c.expect, oldShape, r.narration ?? "", [], todayWithNoteless(calls, run));
  // The expert grades read what the runner's read: the old shape, or a Writer's own calls (saved as gradeCalls since
  // Dec 7). They read old field names, so today's raw calls dropped the numbers a note carried (keys run 2's $280).
  // A Writer's loosened sale is read against the save's own sale prices, which a row doesn't keep: the saved one stands.
  const grades = grade({ calls: r.gradeCalls ?? (r.mode === "thesis-writer" ? calls : oldShape), narration: r.narration ?? "" }, inputs, c.grade ?? {});
  if (r.mode === "thesis-writer" && r.grades && "saleLoosened" in r.grades) grades.saleLoosened = r.grades.saleLoosened as never;
  return JSON.stringify({ ...r, pass: verdict.pass, why: verdict.why, grades });
});
writeFileSync(out, lines.join("\n") + "\n");
console.log(`${out}: ${lines.length} runs graded again`);
