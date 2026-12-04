/**
 * Expert review 2.5 (Dec 4, 2026): the rest of the facts. On the stand-in
 * book (lib/agent/__fixtures__/portfolio-snapshot-standin.ts), a trade
 * waiting for the owner reads in the stock row's words, with when and at
 * what price it was placed and the move since; a sale also the first sale
 * proposed on the holding (2.5-8). Each old text, then the new.
 */
export const REVIEW_2_5_TEXT: ReadonlyArray<readonly [string, string]> = [
  [
    '- Sell 50 shares of BBB, proposed 9 times since Tue, Oct 20 · Analyst Two. Its reason:',
    "- BBB: sell 50 sh, placed Nov 11 09:40 ET at $305.00: -1.6% since, $250 less on these shares; first proposed Oct 20 at $340.00, 9 sales proposed since: -11.8% since, $2,000 less on these shares · Analyst Two. Its reason:",
  ],
  [
    "- Buy 10 shares of CCC, proposed Wed, Nov 11 · Analyst One. Its reason:",
    "- CCC: buy 10 sh, placed Nov 11 09:35 ET at $120.40: +0.5% since, $6 more on these shares · Analyst One. Its reason:",
  ],
];

/** The text with the review's rewrites applied. */
export function withReview25(text: string): string {
  return REVIEW_2_5_TEXT.reduce((t, [was, is]) => t.split(was).join(is), text);
}

const OLD_BANNER = "\n═══════════════════════════════════════════════════════════════════\nYOUR PLAYBOOKS — the ones you write a stock's triggers from\n═══════════════════════════════════════════════════════════════════\n";

/**
 * The analyst's playbooks (2.5-3): under a plain heading, each playbook
 * ending with our record on it, by its id ("no closed trades yet" when it has
 * none; no line when it wasn't read), where the record was unlabelled lines of its own.
 */
export function withReview25Playbooks(text: string, record: Record<string, string> | null | undefined, noRecord: string): string {
  if (!text.startsWith(OLD_BANNER)) return text;
  const body = text.slice(OLD_BANNER.length).replace(/\n+$/, "");
  // A record that wasn't read (null) puts no line on any playbook.
  const each = body.split("\n\n").map((p) => (record ? `${p}\n  ${record[p.slice(0, p.indexOf(" — "))] ?? noRecord}` : p));
  return `## Your playbooks: the ones you write a stock's triggers from\n${each.join("\n\n")}`;
}
