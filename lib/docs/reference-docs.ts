/**
 * The generated reference docs (docs/guide/reference/), built from the code
 * so they can't drift from it: the trigger measures from MEASURES, the
 * setups from SETUPS. guide.test.ts fails when a file is out of date;
 * regenerate with `UPDATE_GUIDE=1 npx jest lib/docs/guide`.
 */

import { DIALOG_ACTIONS, MEASURES, TRIGGER_TYPES, directionWords, sentenceOf, type Condition, type MeasureDef } from "@/lib/agent/triggers/condition";
import { rangeWords, valueRange } from "@/lib/agent/triggers/condition/range";
import type { Trigger, TriggerAction } from "@/lib/agent/triggers/types";
import { SETUPS, isWatchingPlaybook, type Setup } from "@/lib/agent/knowledge/setups";
import { TRIGGER_TYPE_DOCS } from "./trigger-examples";

const ACTION_WORD: Record<TriggerAction, string> = { ENTER: "buy", ADD: "add", TRIM: "trim", EXIT: "sell", STOP_WATCHING: "stop watching", REVIEW: "review", RUN_PORTFOLIO_MANAGER: "run the Portfolio Manager" };

const days = (n: number) => (n === 0 ? "none" : n === 1 ? "1 day" : `${n} days`);

function measureSection(m: MeasureDef): string[] {
  const fresh = m.fresh() as Condition;
  const actions = m.actions ?? DIALOG_ACTIONS;
  const range = valueRange(fresh);
  const facts: string[] = [
    `\`watch: "${m.id}"\``,
    m.buttons ? `is: ${m.buttons.map((b) => `\`${b.is}\``).join(" / ")}` : null,
    m.value.none ? "no number" : range ? `value: ${rangeWords(range)}` : `value: ${[m.value.prefix, m.value.suffix].filter(Boolean).join(" … ") || "a number"}`,
    `actions: ${actions.map((a) => ACTION_WORD[a]).join(", ")}`,
    m.reads?.length ? `reads: ${m.reads.join(", ")}` : m.timed ? null : "reads: the live quote",
    m.timed ? "a clock, stands alone" : null,
  ].filter((x): x is string => x != null);

  const out = [`### ${m.label.replace(/^[^A-Za-z]+/, "")}`, "", facts.join(" · "), ""];
  // What each direction fires on: the words the agents' tools describe `is` with.
  const means = directionWords(m);
  if (means) out.push(`\`is\`: ${means}`, "");
  // What it takes, in the line the agents' condition form gives it.
  if (m.takes) out.push(`Takes: ${m.takes}`, "");

  if (m.variables) {
    const how = m.variables.mode === "replace" ? "stands in for the number" : "the number is measured from it";
    out.push(`**Variables** (${how}):`, "");
    for (const v of m.variables.options) out.push(`- \`${v.id}\`: ${v.label}${v.position ? " (only once we own the stock)" : ""}`);
    out.push("");
  }
  const settings = m.settings ?? [];
  if (settings.length) {
    out.push("**Settings:**", "");
    for (const s of settings) {
      const bits = [s.label, s.range ? rangeWords(s.range) : null, s.default != null ? `default ${String(s.default)}` : null].filter(Boolean);
      out.push(`- \`${s.key}\`${bits.length ? `: ${bits.join(", ")}` : ""}`);
    }
    out.push("");
  }

  const examples = TRIGGER_TYPE_DOCS.flatMap((t) => t.examples).filter((e) => !("match" in e.when) && e.when.watch === m.id);
  if (examples.length) {
    out.push("**Examples:**", "");
    for (const e of examples) out.push(`- "${sentenceOf({ action: e.action, predicate: e.when })}". ${e.why}`, "", "  ```json", `  ${JSON.stringify({ action: e.action, predicate: e.when })}`, "  ```", "");
  }
  return out;
}

export function triggerMeasuresMarkdown(): string {
  const out: string[] = [
    "# Trigger measures",
    "",
    "**Every condition a trigger can watch, with the shape it's saved in.** The thirteen measures, grouped by the six types of the Add trigger menu.",
    "",
    "This file is built from `MEASURES` in `lib/agent/triggers/condition/catalog.ts` and the examples in `lib/docs/trigger-examples.ts`; don't edit it by hand. What a trigger is and when one fires is [Triggers](../concepts/triggers.md).",
    "",
    "## The shape",
    "",
    "A trigger is an action and a condition. A condition is one shape everywhere (the form, the save, the agents' tools): `{ watch, is?, value?, variable?, settings? }`, or `{ match: \"all\", conditions: [...] }` for two or more that must all hold. Either of two is two triggers. `watch` names the measure below; the rest are that measure's own fields. Anything else in a trigger list reads as a removed condition.",
    "",
    "Actions are `ENTER` (buy), `ADD`, `TRIM`, `EXIT` (sell) and `REVIEW`. Every trigger reads as one sentence, from `describe.ts`.",
    "",
  ];
  for (const t of TRIGGER_TYPES) {
    const doc = TRIGGER_TYPE_DOCS.find((d) => d.type === t.id);
    out.push(`## ${t.label}`, "");
    if (doc) out.push(`${doc.blurb} ${doc.checked}`, "");
    for (const m of t.measures) out.push(...measureSection(m));
  }
  // The measures no stock carries: the account's own triggers, on the market.
  out.push(
    "## The account's own",
    "",
    "A trigger on the market belongs to the account (`Account.marketTriggers`, `lib/agent/triggers/market.ts`), not to a stock: no stock inherits it, and no Add trigger menu or agent's tool offers it. Its one action is `RUN_PORTFOLIO_MANAGER`: when it fires it starts one Portfolio Manager run for the account. Checked every 5 minutes in market hours, never on a quote older than 15 minutes; the turn is read on the 4:20 PM close pass, from two years of SPY's daily closes.",
    "",
  );
  for (const m of Object.values(MEASURES).filter((x) => x.account)) {
    const example = { action: "RUN_PORTFOLIO_MANAGER", predicate: { value: 2, ...m.fresh() } };
    out.push(...measureSection(m), "**Example:**", "", `- "${sentenceOf(example)}".`, "", "  ```json", `  ${JSON.stringify(example)}`, "  ```", "");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

function setupSection(s: Setup): string[] {
  const w = s.words;
  const out = [`## ${w.name}`, "", `\`${s.id}\``, "", w.about, ""];
  if (w.qualifies.length) out.push("**What qualifies:**", "", ...w.qualifies.map((p) => `- ${p}`), "");
  if (w.ways?.length) out.push("**The ways in** (each moves the stock onto a trade playbook):", "", ...w.ways.map((x) => `- ${x.name}, onto ${SETUPS.find((t) => t.id === x.playbook)?.words.name ?? x.playbook}: ${x.starts}`), "");
  if (w.howToRead.length) out.push("**How to read it:**", "", ...w.howToRead.map((c) => `- ${c}`), "");
  if (w.rules.length) out.push(w.ways?.length ? "**When it's done:**" : "**Its rules** (size, adds, a report, the floor, a flush, after a sale):", "", ...w.rules.map((r) => `- ${r}`), "");
  for (const [on, label] of [["WATCH", "on a watch"], ["PROPOSAL", "with the buy"], ["FILL", "at the fill"]] as const) {
    const lines = s.triggers.filter((t) => t.writtenOn === on);
    if (lines.length) out.push(`**Triggers ${label}:**`, "", ...lines.map((t) => `- ${sentenceOf(t as unknown as Trigger)}. ${t.rationale}`), "");
  }
  return out;
}

/**
 * A playbook page's rules (docs/guide/playbooks/<page>.md): the section between "## The rules" and the next
 * heading is this text, built from the code like the Setups reference. The rest of the page is written by hand.
 */
export function playbookRulesMarkdown(id: string): string {
  const s = SETUPS.find((x) => x.id === id);
  if (!s) throw new Error(`No playbook ${id}`);
  const [, , , , ...rest] = setupSection(s);
  return ["Built from the code (`lib/agent/knowledge/setups.ts`, `playbook-templates.ts`); don't edit it here.", "", ...rest].join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

/** Each playbook page and the playbook it draws its rules from. */
export const PLAYBOOK_PAGES: Readonly<Record<string, string>> = { compounder: "COMPOUNDER_ACCUMULATION", pullback: "MA_PULLBACK", "momentum-flag": "MOMENTUM_FLAG", "before-an-event": "PRE_CATALYST", drift: "PEAD", breakout: "BASE_BREAKOUT", "episodic-pivot": "EPISODIC_PIVOT", "sector-selloff": "SECTOR_SELLOFF_LEADER" };

/** A playbook page with its rules section rebuilt from the code. */
export function withPlaybookRules(page: string, id: string): string {
  const start = page.indexOf("## The rules\n");
  const end = page.indexOf("\n## ", start + 1);
  if (start < 0 || end < 0) throw new Error("A playbook page needs a ## The rules section followed by another section.");
  return `${page.slice(0, start)}## The rules\n\n${playbookRulesMarkdown(id)}${page.slice(end)}`;
}

export function setupsMarkdown(): string {
  const watching = SETUPS.filter(isWatchingPlaybook);
  const trade = SETUPS.filter((s) => !isWatchingPlaybook(s));
  const out: string[] = [
    "# Playbooks",
    "",
    `**Every playbook, with its rules.** The ${trade.length} trade playbooks, the kinds of trade an analyst can take, then the ${watching.length} watching playbooks, one per analyst, that a watched stock waits on until a way in starts. Each is two parts: its words (what it is, what qualifies, how to read it, its rules) and its triggers.`,
    "",
    "This file is built from `SETUPS` in `lib/agent/knowledge/setups.ts`; don't edit it by hand. These are the defaults: an account sees each playbook's triggers in Settings → Playbook (`lib/agent/knowledge/playbooks.ts`; the seed is `playbook-templates.ts`), and can change its floor trigger's closest distance there (`setup-overrides.ts`). A `{name}` in a trigger is a chart price the run fills when it writes the trigger. How an analyst picks its playbooks is [Analysts](../concepts/analysts.md); how the Writer uses one is [the Writer](../agents/writer.md).",
    "",
    "Each trade playbook carries its own buy condition. A watching playbook's triggers only ask for a look: when one decides a way has started, the stock moves onto that way's trade playbook.",
    "",
  ];
  for (const s of trade) out.push(...setupSection(s));
  out.push("# Watching playbooks", "");
  for (const s of watching) out.push(...setupSection(s));
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}
