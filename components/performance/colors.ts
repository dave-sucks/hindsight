/**
 * The Performance charts' colours, all from the app's tokens.
 *
 * Five that stay apart for a colour-blind reader in this order (purple, orange,
 * blue, green, ink; checked pair by pair), and grey for the quiet group: a
 * review, a note, "Other". A sixth named colour would be a guess between two
 * of these, so a chart names five groups at most and folds the rest.
 *
 * A group that means the same thing everywhere (a sell, a fill, an expiry)
 * keeps one colour on every chart and table; anything else takes the next
 * colour by its size over the whole range, so a filter never repaints it.
 */
import { COMPLETED } from "@/lib/performance/agent-work-terms";
import { OTHER } from "@/lib/performance/slice";
import { END_REASON_LABEL } from "@/lib/runs/ending";

export const PALETTE = ["var(--chart-3)", "var(--negative)", "var(--brand-blue)", "var(--positive)", "var(--foreground)"] as const;
export const QUIET = "var(--muted-foreground)";
const [PURPLE, ORANGE, BLUE, GREEN, INK] = PALETTE;

/** What a fire or a look is for, in the order a chart stacks them. */
export const ACTION_COLORS = { Review: QUIET, Sell: ORANGE, Trim: PURPLE, Buy: GREEN, Add: BLUE, "Stop watching": INK };
/** How a fire was handled. */
export const ON_FIRE_COLORS = { "Send to Agent": PURPLE, "Flag for Review": BLUE, Auto: INK, "Stopped watching": QUIET };
/** What a run did with a stock. */
export const OUTCOME_COLORS = { "Proposal or trade": PURPLE, "Level or trigger change": GREEN, "Research rewrite": BLUE, "Note only": QUIET, "Trade refused": INK, Nothing: ORANGE };
/** How a proposal stands or ended; the rarer endings fold into Other. */
export const PROPOSAL_COLORS = { Filled: GREEN, Expired: ORANGE, Waiting: BLUE, Declined: INK, Withdrawn: PURPLE };
/** How a run ended: completed, or the reason it gave; the rarer endings fold into Other. */
export const END_COLORS = {
  [COMPLETED]: GREEN, [END_REASON_LABEL.step_limit]: ORANGE, [END_REASON_LABEL.timeout]: PURPLE,
  [END_REASON_LABEL.missing_output]: BLUE, [END_REASON_LABEL.error]: INK,
};
/** Which kind of run looked. */
export const LOOKED_BY_COLORS = { "Morning run": PURPLE, "Trigger run": BLUE };

/** The colours for a chart's named groups: the fixed ones when the grouping has them, else the palette in order. */
export function colorsFor(keys: readonly string[], fixed?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = { [OTHER]: QUIET };
  keys.forEach((k, i) => { out[k] = fixed?.[k] ?? PALETTE[i] ?? QUIET; });
  return out;
}
