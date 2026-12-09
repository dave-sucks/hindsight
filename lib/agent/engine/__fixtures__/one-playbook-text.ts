/**
 * Expert review 1.16-6: a playbook has one text, the same in every run (`playbookText`,
 * lib/agent/knowledge/playbooks.ts). The Writer's block and the morning run's rules were each a cut of it, under
 * their own headings and labels. This lists each line of an old block that the new one no longer carries, once its
 * label is said the way the one text says it ("What qualifies a buy", "Its lines for a stock we watch"), so a test
 * shows the old block's words all came along: an empty list.
 */
import { playbookTitle, type Setup } from "@/lib/agent/knowledge/setups";

/** The morning run's and discovery's block before 1.16-6 (playbookRulesText, deleted): each playbook's name, what qualifies and its rules. */
export function rulesBlockThen(setups: readonly Setup[]): string | undefined {
  if (!setups.length) return undefined;
  return (setups.length === 1 ? "## The playbook's rules\n" : "## Your playbooks' rules\n") + setups.map((s) => [playbookTitle(s), `What qualifies: ${s.words.qualifies.join("; ")}`, ...(s.words.rules.length ? [`Its rules: ${s.words.rules.join("; ")}`] : [])].join("\n")).join("\n\n");
}

const LABELS: Array<[RegExp, string]> = [
  [/^## Your playbooks: the ones you write a stock's triggers from$/, "## Your playbooks"],
  [/^## Your playbooks' rules$|^## The playbook's rules$/, "## Your playbooks"],
  [/^What qualifies: /, "What qualifies a buy: "],
  [/^The playbook's watch triggers:$/, "Its lines for a stock we watch:"],
];

const KEYS = "Where each key comes from: ";
/** A keys line whose every key is said the same way on a keys line of the new block: it lists the holding lines' keys too. */
function keysCameAlong(l: string, lines: string[]): boolean {
  if (!l.startsWith(KEYS)) return false;
  const said = lines.filter((n) => n.startsWith(KEYS)).flatMap((n) => n.slice(KEYS.length).replace(/\.$/, "").split("; "));
  return l.slice(KEYS.length).replace(/\.$/, "").split("; ").every((k) => said.includes(k));
}

/** The old block's lines the new one lacks, each said with the one text's label; [] when every line came along. */
export function linesLeftBehind(old: string | undefined, now: string | undefined): string[] {
  if (old === undefined) return now === undefined ? [] : ["(no old block)"];
  const lines = (now ?? "").split("\n");
  return old
    .split("\n")
    .map((l) => LABELS.reduce((s, [re, to]) => s.replace(re, to), l.trim()))
    // A playbook's name alone (the rules block's) is the start of its first line now: its name and what it is.
    .filter((l) => l && !lines.some((n) => n === l || n.startsWith(`${l}: `)) && !keysCameAlong(l, lines));
}
