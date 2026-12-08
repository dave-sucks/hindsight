/**
 * playbook-fields.ts — the fields of a playbook that are rules in code rather
 * than sentences (setups.ts: `expectation`, `sale.floor`, `entry.chaseLimitPct`,
 * `entry.windowDays`), put into words for Settings → Playbook, where every
 * playbook shows every field: "None" where it sets none. Each says what the
 * rule is and, for a chart key, how code prices it (PLACEHOLDERS), so a
 * `{pivotExpected}` reads "20% above the base's high", priced as "the pivot ×
 * 1.2". The words for a target and a deadline are the ones the agents read
 * (`expectedToWords`, `expectedByWords`).
 */
import { expectedByWords, expectedToWords, PLACEHOLDER_NAMES, PLACEHOLDERS, type Placeholder, type Setup } from "./setups";

export interface PlaybookField {
  /** The rule, in a sentence. */
  says: string;
  /** How code turns it into a price ("the pivot × 1.2"), read after "Priced as". */
  priced?: string;
}

export interface PlaybookFields {
  expects: PlaybookField;
  floor: PlaybookField;
  chase: PlaybookField;
  reportWindow: PlaybookField;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pricedAs = (key: Placeholder) => (PLACEHOLDERS[key] ? `${PLACEHOLDERS[key]}.` : undefined);

export function playbookFields(s: Setup): PlaybookFields {
  const e = s.expectation;
  const expects: PlaybookField = e
    ? {
        says: `${cap(expectedToWords(e.to))}, ${expectedByWords(e.by)}. Wrong under the floor.`,
        priced: typeof e.to === "string" ? pricedAs(e.to) : `the buy's price × ${Number((1 + e.to.pct / 100).toFixed(4))}.`,
      }
    : { says: "None: no target and no deadline." };

  const f = s.sale.floor;
  const widest = "No wider than the analyst's widest stop, no closer than its Closest stop.";
  const floor: PlaybookField = !f
    ? { says: `None of its own: the sell price named with the buy. ${widest}` }
    : "key" in f
      ? { says: `${cap(PLACEHOLDER_NAMES[f.key] ?? f.key)}. ${widest}`, priced: pricedAs(f.key) }
      : { says: `One ATR under the average its Buy if trigger names, or under the buy when that is lower. ${widest}` };

  const chase: PlaybookField =
    s.entry.chaseLimitPct != null
      ? { says: `At most ${s.entry.chaseLimitPct}% past the buy trigger's price.` }
      : { says: "None as a number: only what its Buy if trigger says." };

  const w = s.entry.windowDays;
  const reportWindow: PlaybookField = w
    ? { says: `${w[0]} to ${w[1]} trading days after the report (the report day is 0).` }
    : { says: "None: not tied to a report." };

  return { expects, floor, chase, reportWindow };
}
