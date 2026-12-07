/**
 * voice-count.ts — does what the agents wrote follow lib/agent/voice.ts?
 *
 *   npx tsx scripts/voice-count.ts after.jsonl
 *   npx tsx scripts/voice-count.ts before.jsonl after.jsonl
 *
 * Reads the files hero-case.ts writes with --written (every agent's case, the
 * account cases' write-up and notes too) and counts, per file:
 * notes written, their average length in words, and every place a saved
 * note or the narration uses words the rules forbid (tool and field names,
 * codes, describing the checking, "the principal", "this seat", the
 * bracket), and how many notes fit the length and tone the rules ask for
 * (noteCheck: two to four sentences, about 60 to 90 words, three numbers,
 * none of the desk's words). The research writer's own note is left out: it
 * keeps its sections and source tags by design; its saved decision is counted.
 * Then, per agent, the desk's words (DESK_WORDS) in everything it wrote and
 * said, which the rules ask it to put in plain words.
 * A count, not a score: the PR prints both columns and the worst lines.
 */
import { readFileSync } from "fs";
import { DESK_WORDS, noteCheck } from "@/lib/agent/voice";
import { FIELD_CONTRACT } from "@/lib/agent/tools/field-contract";

/** Every tool's name the owner should never read: today's write tools (their registry), the reads, and the retired ones. */
const TOOL_NAMES = [...Object.keys(FIELD_CONTRACT).filter((k) => k.includes("_")), "close_position", "manage_position", "record_run_summary", "complete_run"];

const FORBIDDEN: Array<[string, RegExp]> = [
  ["tool name", new RegExp(`\\b(${TOOL_NAMES.join("|")}|get_[a-z_]+)\\b`, "g")],
  ["code", /\b[A-Z]{2,}_[A-Z_]+\b|\b(ENTER|EXIT|REVIEW|TRIM)\b|\b(PEAD|PDUFA|RISK_ON)\b/g],
  ["bracket", /\[Belief unchanged|\[STRUCTURED|\[WEB:/g],
  ["checking", /\bvalidat\w*|\bpredicate\b|\bgates?\b|execution time|\bladder\b|re-ladder\w*|\boverrid\w*|close-out|false fire/gi],
  ["principal", /\bthe principal\b|\bthis seat\b/gi],
  ["shorthand", /\bdrift\w*|time-hold|trend template|\bR\/R\b|\bATR\b|\brungs?\b|fire mode|\bslot\b/gi],
];

interface Run { case: string; mode?: string; run: number; narration?: string; said?: string; saved?: Array<{ tool: string; field: string; text: string }>; invalid?: Array<{ tool: string; error: string }> }

/** A note, which the rules' length and tone are for: a note on a stock, and every reason written beside an action. */
const isNote = (s: { tool: string; field: string }) => s.field === "note" || /(^|[._])reason$/.test(s.field);

const words = (t: string) => t.split(/\s+/).filter(Boolean).length;

/** Forbidden words in some texts: per kind, per 1,000 words, and the worst lines. */
function tally(texts: string[]) {
  const hits: Record<string, number> = Object.fromEntries(FORBIDDEN.map(([k]) => [k, 0]));
  const worst: Array<{ n: number; text: string }> = [];
  for (const text of texts) {
    let n = 0;
    for (const [k, re] of FORBIDDEN) {
      const m = text.match(re)?.length ?? 0;
      hits[k] += m;
      n += m;
    }
    if (n > 0) worst.push({ n, text });
  }
  const all = texts.reduce((s, t) => s + words(t), 0);
  const total = Object.values(hits).reduce((a, b) => a + b, 0);
  return { hits, total, per1000: all ? Math.round((total / all) * 10000) / 10 : 0, worst };
}

/** A file's runs, each with what it said and saved (an older file's account cases said, and saved nothing). */
function read(path: string): Array<Run & { narration: string; saved: NonNullable<Run["saved"]> }> {
  return readFileSync(path, "utf8").split("\n").filter(Boolean).map((l) => {
    const r = JSON.parse(l) as Run;
    return { ...r, narration: r.narration ?? r.said ?? "", saved: r.saved ?? [] };
  });
}

/** The writer's narration is its research note, which the rules leave alone. */
const spokenBy = (r: ReturnType<typeof read>[number]) => (r.saved.some((s) => s.tool === "submit_thesis") ? "" : r.narration);

/** Per agent: its runs, the words it wrote and said, and each desk word's count in them. */
function deskWords(runs: ReturnType<typeof read>) {
  const byAgent = new Map<string, { runs: number; words: number; hits: Record<string, number> }>();
  for (const r of runs) {
    const agent = r.mode ?? "unknown";
    const a = byAgent.get(agent) ?? { runs: 0, words: 0, hits: {} };
    a.runs++;
    for (const text of [...r.saved.map((s) => s.text), spokenBy(r)]) {
      a.words += words(text);
      for (const [name, re] of DESK_WORDS) {
        const n = text.match(new RegExp(re.source, "gi"))?.length ?? 0;
        if (n) a.hits[name] = (a.hits[name] ?? 0) + n;
      }
    }
    byAgent.set(agent, a);
  }
  return byAgent;
}

function count(path: string) {
  const runs = read(path);
  const notes = runs.flatMap((r) => r.saved.filter(isNote));
  const narration = runs.map(spokenBy).filter(Boolean);
  const saved = tally(runs.flatMap((r) => r.saved.map((s) => s.text)));
  const spoken = tally(narration);
  const hits = Object.fromEntries(FORBIDDEN.map(([k]) => [k, saved.hits[k] + spoken.hits[k]]));
  const worst = [...saved.worst, ...spoken.worst];
  return {
    runs: runs.length,
    notes: notes.length,
    avgNoteWords: notes.length ? Math.round(notes.reduce((s, n) => s + words(n.text), 0) / notes.length) : 0,
    notesThatFit: notes.filter((n) => noteCheck(n.text).length === 0).length,
    savedPer1000: saved.per1000,
    spokenPer1000: spoken.per1000,
    hits,
    worst: worst.sort((a, b) => b.n - a.n).slice(0, 3),
    invalid: runs.flatMap((r) => (r.invalid ?? []).map((x) => `${r.case} run ${r.run}: ${x.tool} — ${x.error}`)),
    desk: deskWords(runs),
  };
}

const files = process.argv.slice(2);
if (files.length < 1 || files.length > 2) throw new Error("usage: voice-count.ts [before.jsonl] after.jsonl");
const b = count(files[files.length - 1]);
const a = files.length === 2 ? count(files[0]) : b;
const one = files.length === 1;

/** The desk words per agent, per 1,000 words it wrote and said, and the three it used most. */
for (const [label, r] of (one ? [["", b]] : [["Before", a], ["After", b]]) as Array<[string, typeof b]>) {
  console.log(`\n${label ? `${label}, desk` : "Desk"} words per agent:\n| Agent | Runs | Words | Desk words | Per 1,000 | Most used |\n|---|---|---|---|---|---|`);
  for (const [agent, d] of [...r.desk].sort()) {
    const total = Object.values(d.hits).reduce((s, n) => s + n, 0);
    const most = Object.entries(d.hits).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, n]) => `${k} ${n}`).join(", ");
    console.log(`| ${agent} | ${d.runs} | ${d.words} | ${total} | ${d.words ? Math.round((total / d.words) * 10000) / 10 : 0} | ${most || "—"} |`);
  }
}
console.log("");
if (one) {
  console.log(`| | Count |\n|---|---|`);
  console.log(`| Runs | ${b.runs} |\n| Notes and reasons written | ${b.notes} |\n| Average note, words | ${b.avgNoteWords} |\n| Notes that fit the rules' length and tone | ${b.notesThatFit} |`);
  console.log(`| Forbidden words per 1,000, saved text | ${b.savedPer1000} |\n| Forbidden words per 1,000, narration | ${b.spokenPer1000} |`);
  for (const [k] of FORBIDDEN) console.log(`| — ${k} | ${b.hits[k]} |`);
  console.log(`| Tool calls that failed the schema | ${b.invalid.length} |`);
  if (b.invalid.length) console.log(`\nCalls that failed the schema:\n${b.invalid.map((x) => `- ${x}`).join("\n")}`);
  console.log(`\nWorst lines:`);
  for (const w of b.worst) console.log(`- (${w.n}) ${w.text.slice(0, 300)}${w.text.length > 300 ? "…" : ""}`);
  process.exit(0);
}
console.log(`| | Before | After |\n|---|---|---|`);
console.log(`| Runs | ${a.runs} | ${b.runs} |`);
console.log(`| Notes and reasons written | ${a.notes} | ${b.notes} |`);
console.log(`| Average note, words | ${a.avgNoteWords} | ${b.avgNoteWords} |`);
console.log(`| Notes that fit the rules' length and tone | ${a.notesThatFit} | ${b.notesThatFit} |`);
console.log(`| Forbidden words per 1,000, saved text | ${a.savedPer1000} | ${b.savedPer1000} |`);
console.log(`| Forbidden words per 1,000, narration | ${a.spokenPer1000} | ${b.spokenPer1000} |`);
for (const [k] of FORBIDDEN) console.log(`| — ${k} | ${a.hits[k]} | ${b.hits[k]} |`);
console.log(`| Tool calls that failed the schema | ${a.invalid.length} | ${b.invalid.length} |`);
for (const [label, r] of [["Before", a], ["After", b]] as const) {
  if (r.invalid.length) console.log(`\n${label}, calls that failed the schema:\n${r.invalid.map((x) => `- ${x}`).join("\n")}`);
}
for (const [label, r] of [["Before", a], ["After", b]] as const) {
  console.log(`\n${label}, worst lines:`);
  for (const w of r.worst) console.log(`- (${w.n}) ${w.text.slice(0, 300)}${w.text.length > 300 ? "…" : ""}`);
}
