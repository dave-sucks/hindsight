/**
 * hero-case-analysts.ts — put today's strategy on the saved cases' analysts
 * (gap g-case-analyst-text).
 *
 *   npx tsx --env-file=.env.local scripts/hero-case-analysts.ts [--dry-run] [case ...]
 *
 * A case rebuilds its instructions and tools with today's code, but its
 * analyst is the one it saved when it was cut. After the owner rewrites an
 * analyst's strategy, run this so the cases are scored on the strategy the
 * analyst has now. With no case named it goes through every case in
 * scripts/hero-cases/.
 *
 * Read-only against the database (one read of the analysts, in a read-only
 * transaction); writes only the case files. For each case whose analyst is
 * on the list today it writes the strategy text and the playbook list
 * (lib/agent/yardstick/todays-analyst.ts) and adds a line to `source.notes`.
 * The analyst's name, its sizes (made-up figures on a committed case), its
 * universe and everything about the stock and its day stay the case's own.
 * A case whose analyst is gone today is left as it was, and named.
 */
import { readFileSync, readdirSync, writeFileSync } from "fs";
import { prisma } from "@/lib/prisma";
import { caseAnalyst, withTodaysAnalyst, type TodaysAnalyst } from "@/lib/agent/yardstick/todays-analyst";

const DIR = "scripts/hero-cases";

type CaseFile = { promptArgs: Record<string, unknown>; source?: { notes?: string[] } & Record<string, unknown> };

/** The book a case was cut from, where it says. */
function environmentOf(c: CaseFile): string | null {
  const p = c.promptArgs as { environment?: string; config?: { tradingEnvironment?: string | null } };
  return p.environment ?? p.config?.tradingEnvironment ?? null;
}

/**
 * The file's own way of writing JSON (one-space indent or one line, non-ASCII escaped or not, a last newline
 * or none), so a rewrite changes the lines that changed and no others. Null when the file is written some other way.
 */
function styleOf(raw: string, parsed: unknown): ((x: unknown) => string) | null {
  const end = raw.endsWith("\n") ? "\n" : "";
  const ascii = (t: string) => t.replace(/[\u0080-\uffff]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
  const styles: Array<(x: unknown) => string> = [(x) => JSON.stringify(x, null, 1), (x) => ascii(JSON.stringify(x, null, 1)), (x) => JSON.stringify(x), (x) => ascii(JSON.stringify(x))];
  const style = styles.find((w) => w(parsed) + end === raw);
  return style ? (x) => style(x) + end : null;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const named = args.filter((a) => !a.startsWith("--"));
  const names = named.length ? named : readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "account-grades.json").map((f) => f.slice(0, -5)).sort();

  const [, analysts] = await prisma.$transaction([
    prisma.$executeRawUnsafe("SET TRANSACTION READ ONLY"),
    prisma.agentConfig.findMany({ select: { name: true, analystPrompt: true, setupIds: true, tradingEnvironment: true }, orderBy: [{ tradingEnvironment: "asc" }, { name: "asc" }] }),
  ]);
  const today = new Date().toISOString().slice(0, 10);

  console.log("| Case | Analyst | Strategy text | Playbooks |\n|---|---|---|---|");
  for (const name of names) {
    const file = `${DIR}/${name}.json`;
    const raw = readFileSync(file, "utf8");
    const c = JSON.parse(raw) as CaseFile;
    const { case: next, change, unknown } = withTodaysAnalyst(c, analysts as TodaysAnalyst[], environmentOf(c));
    if (unknown) console.log(`| ${name} | ${unknown} | left as it was: no analyst of that name today | |`);
    else if (!change) console.log(`| ${name} | ${caseAnalyst(c) ?? "none"} | ${caseAnalyst(c) ? "today's already" : ""} | |`);
    else {
      const playbooks = change.playbooksWas && change.playbooksWas.join(", ") === change.playbooksAre.join(", ") ? "the same" : `${change.playbooksWas ? change.playbooksWas.join(", ") : "none saved"} → ${change.playbooksAre.join(", ")}`;
      console.log(`| ${name} | ${change.analyst} | ${change.was.toLocaleString("en-US")} → ${change.is.toLocaleString("en-US")} characters | ${playbooks} |`);
      if (dryRun) continue;
      const source = (next.source ??= {});
      (source.notes ??= []).push(`promptArgs: ${change.analyst}'s strategy text and playbook list are today's, written ${today} (scripts/hero-case-analysts.ts); the case was cut with a text of ${change.was.toLocaleString("en-US")} characters${change.playbooksWas ? ` and the playbooks ${change.playbooksWas.join(", ")}` : " and no playbook list"}.`);
      const write = styleOf(raw, c);
      if (!write) console.warn(`${name}: the file is written in a way this script doesn't know, so the whole file is rewritten with a one-space indent`);
      writeFileSync(file, write ? write(next) : JSON.stringify(next, null, 1) + "\n");
    }
  }
  if (dryRun) console.log("\n--dry-run: nothing written.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
