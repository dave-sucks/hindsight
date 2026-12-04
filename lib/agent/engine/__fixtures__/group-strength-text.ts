/**
 * Gap g-group-strength (Dec 3, 2026): the market numbers rank the 11 sector
 * funds over 3 months against the S&P as well as on the day
 * (docs/guide/agents/market-reviewer.md, "The market numbers"). On the
 * stand-in book no sector fund has a snapshot, so the line says it couldn't
 * be read. The old text, then the new.
 */
export const GROUP_STRENGTH_TEXT: ReadonlyArray<readonly [string, string]> = [
  [
    "- The sector funds against their 50-day average couldn't be read: none is in the morning chart snapshot.\n",
    "- The sector funds against their 50-day average couldn't be read: none is in the morning chart snapshot.\n- The sector funds over 3 months couldn't be read: none is in the morning chart snapshot.\n",
  ],
];

/** The text with the change applied. */
export function withGroupStrength(text: string): string {
  return GROUP_STRENGTH_TEXT.reduce((t, [was, is]) => t.split(was).join(is), text);
}
