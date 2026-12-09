/**
 * Gap g-style-rules-shared (Dec 3, 2026): a rule for one trading style leaves
 * the shared text for its playbook (`rules` on each Setup, printed as "Its
 * rules" under the playbook's Needs) and the shared text says "what the
 * playbook says". Each old text, then the new.
 */
import { getSetup } from "@/lib/agent/knowledge/setups";

export const STYLE_RESEARCH: ReadonlyArray<readonly [string, string]> = [
  [
    "An average target far above the price, with estimates revised up in the last four weeks, is a reason for a bullish outlook.",
    "What they mean for the outlook is the playbook's to say.",
  ],
  [
    "A long-dated compounder may want a wider heads-up (7 days before).",
    "A playbook whose rules want a wider heads-up says so.",
  ],
];

export const STYLE_MANAGER: ReadonlyArray<readonly [string, string]> = [
  [
    "read next the watches near their 52-week high and ahead of the S&P over the month: the stocks that held up through the fall are the ones that lead the turn, so they are the first buys, and code buys them at half size while the market is cautious.",
    "read next the watches whose buy is true or near: whether this market suits a buy is its playbook's to say, and code sizes a buy at half while the market is cautious.",
  ],
];

function apply(pairs: ReadonlyArray<readonly [string, string]>, text: string): string {
  return pairs.reduce((t, [was, is]) => {
    if (!t.includes(was)) throw new Error(`the text has no "${was.slice(0, 40)}"`);
    return t.split(was).join(is);
  }, text);
}

export const withStyleResearch = (text: string) => apply(STYLE_RESEARCH, text);
export const withStyleManager = (text: string) => apply(STYLE_MANAGER, text);

/** A playbook block with each playbook's rules under its Needs line, as `playbookChecks` prints them. */
export function withStyleRules(text: string): string {
  return text.replace(/(^|\n)(\s*)([A-Z_]+) — [^\n]*\n(\s*)Needs: [^\n]*/g, (block: string, _lead: string, _indent: string, id: string, needsIndent: string) => {
    const rules = getSetup(id)?.words.rules;
    return rules?.length ? `${block}\n${needsIndent}Its rules: ${rules.join("; ")}` : block;
  });
}
