/**
 * request-tokens.ts — each part of each case's first request, counted in
 * tokens (o200k, the tokenizer of the gpt-5 models), beside the saved
 * baseline (docs/plans/TOOLS.md, PR 0 and the free check, §7).
 *
 *   npx tsx scripts/hero-case.ts --all --inputs-only --rebuilt-facts --written <dir>/out.jsonl
 *   npx tsx scripts/request-tokens.ts <dir>/inputs            the table, against the baseline
 *   npx tsx scripts/request-tokens.ts <dir>/inputs --save     the same, and save it as the baseline
 *
 * It reads what `--inputs-only` wrote for each case: `<case>.model.json` (its
 * instructions and its conversation after the tools' hooks, as the model
 * reads them) and `<case>.tools.json` (its tools' definitions). The parts:
 * the instructions; the tools; each `## ` section of the first message
 * (the facts it was sent, named by their heading up to a comma or a
 * bracket); and, after it, each tool's replies together and the run's own
 * turns. No model is called and nothing is read from the database.
 *
 * The baseline is `scripts/request-tokens.json` (run from the repo root), the public cases
 * only: a local case's (`local-*`) numbers are its account's and stay in
 * `local-request-tokens.json` beside it, never committed (.git/info/exclude).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import { countTokens } from "gpt-tokenizer/encoding/o200k_base";

type Parts = Record<string, number>;
type Part = { type?: string; text?: string; toolName?: string; output?: unknown; input?: unknown };
type Message = { role: string; content: string | Part[] };

const BASELINE = "scripts/request-tokens.json";
const LOCAL = "scripts/local-request-tokens.json";
const isLocal = (name: string) => name.startsWith("local-");

const count = (s: string) => (s ? countTokens(s) : 0);
const textOf = (content: Message["content"]) => (typeof content === "string" ? content : content.filter((p) => p.type === "text").map((p) => p.text ?? "").join("\n"));
const outputText = (output: unknown) => {
  const v = output && typeof output === "object" && "value" in output ? (output as { value: unknown }).value : output;
  return typeof v === "string" ? v : JSON.stringify(v);
};

/** A `## ` heading as a part's name: its words up to a comma or a bracket ("Your book, as of 10:04 AM ET" → "Your book"). */
const headingName = (line: string) => line.replace(/^##\s+/, "").split(/[,(]/)[0].trim();

/** One case's parts, in tokens. */
function partsOf(model: { system: unknown; messages: Message[] }, tools: unknown): Parts {
  const parts: Parts = {};
  const add = (k: string, n: number) => n && (parts[k] = (parts[k] ?? 0) + n);
  add("instructions", count(typeof model.system === "string" ? model.system : JSON.stringify(model.system ?? "")));
  add("tools", count(JSON.stringify(tools ?? [])));
  const [first, ...rest] = model.messages;
  // The first message, section by section: what comes before its first heading, then each `## ` section.
  let name = "message: its opening";
  for (const chunk of textOf(first?.content ?? "").split(/^(?=## )/m)) {
    if (chunk.startsWith("## ")) name = `message: ${headingName(chunk.split("\n")[0])}`;
    add(name, count(chunk));
  }
  for (const m of rest) {
    if (typeof m.content === "string") { add(m.role === "user" ? "later messages" : "the run's own turns", count(m.content)); continue; }
    for (const p of m.content) {
      if (p.type === "tool-result") add(`replies: ${p.toolName}`, count(outputText(p.output)));
      else if (p.type === "tool-call") add("the run's own turns", count(`${p.toolName} ${JSON.stringify(p.input ?? {})}`));
      else if (p.type === "text" || p.type === "reasoning") add(m.role === "user" ? "later messages" : "the run's own turns", count(p.text ?? ""));
    }
  }
  return parts;
}

function main() {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith("--"));
  if (!dir || !existsSync(dir)) {
    console.error("usage: npx tsx scripts/request-tokens.ts <inputs dir from hero-case --inputs-only --written> [--save]");
    process.exit(1);
  }
  const names = readdirSync(dir).filter((f) => f.endsWith(".model.json")).map((f) => f.replace(/\.model\.json$/, "")).sort();
  const now: Record<string, Parts> = {};
  for (const name of names) {
    const model = JSON.parse(readFileSync(join(dir, `${name}.model.json`), "utf8"));
    const toolsFile = join(dir, `${name}.tools.json`);
    now[name] = partsOf(model, existsSync(toolsFile) ? JSON.parse(readFileSync(toolsFile, "utf8")) : []);
  }
  const read = (f: string): Record<string, Parts> => (existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")).cases ?? {}) : {});
  const base = { ...read(BASELINE), ...read(LOCAL) };

  const pad = (s: string | number, n: number, left = false) => (left ? String(s).padEnd(n) : String(s).padStart(n));
  const fmt = (n: number | undefined) => (n == null ? "—" : n.toLocaleString("en-US"));
  const change = (a: number | undefined, b: number | undefined) => (a == null || b == null ? "" : a === b ? "same" : `${b - a > 0 ? "+" : ""}${(b - a).toLocaleString("en-US")} (${b - a > 0 ? "+" : ""}${Math.round(((b - a) / Math.max(a, 1)) * 1000) / 10}%)`);
  console.log(`${pad("case / part", 58, true)}${pad("baseline", 10)}${pad("now", 10)}  change`);
  let totalBase = 0;
  let totalNow = 0;
  for (const name of names) {
    const was = base[name];
    const sum = (p: Parts | undefined) => (p ? Object.values(p).reduce((a, b) => a + b, 0) : undefined);
    const [a, b] = [sum(was), sum(now[name])];
    if (a != null) totalBase += a;
    totalNow += b ?? 0;
    console.log(`\n${pad(name, 58, true)}${pad(fmt(a), 10)}${pad(fmt(b), 10)}  ${change(a, b)}`);
    for (const k of [...new Set([...Object.keys(now[name]), ...Object.keys(was ?? {})])]) {
      console.log(`  ${pad(k.slice(0, 54), 56, true)}${pad(fmt(was?.[k]), 10)}${pad(fmt(now[name][k]), 10)}  ${change(was?.[k], now[name][k])}`);
    }
  }
  console.log(`\n${pad(`all ${names.length} cases`, 58, true)}${pad(fmt(totalBase || undefined), 10)}${pad(fmt(totalNow), 10)}`);

  if (args.includes("--save")) {
    const pick = (local: boolean) => Object.fromEntries(Object.entries(now).filter(([n]) => isLocal(n) === local));
    const header = (local: boolean) =>
      `Each part of each ${local ? "local " : ""}case's first request in o200k tokens, as scripts/hero-case.ts --inputs-only --rebuilt-facts built it; the baseline scripts/request-tokens.ts compares against (docs/plans/TOOLS.md, PR 0).${local ? " Never committed." : " Local cases' are in local-request-tokens.json, never committed."}`;
    writeFileSync(BASELINE, JSON.stringify({ _: header(false), cases: pick(false) }, null, 1) + "\n");
    if (Object.keys(pick(true)).length) writeFileSync(LOCAL, JSON.stringify({ _: header(true), cases: pick(true) }, null, 1) + "\n");
    console.log(`\nSaved the baseline: ${Object.keys(pick(false)).length} cases in ${BASELINE}${Object.keys(pick(true)).length ? `, ${Object.keys(pick(true)).length} local in ${LOCAL}` : ""}.`);
  }
}

main();
