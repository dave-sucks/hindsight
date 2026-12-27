/**
 * The Performance charts' colours, all from the app's tokens, and few of them:
 * the app's blue for plain volume, green for what went well or bought, orange
 * for what went badly or sold, grey for the quiet rest. A second or third group
 * of the same kind is a lighter step of the same colour, mixed toward the
 * card, so a chart reads as one thing and not as a box of crayons.
 *
 * A group that means the same thing everywhere (a sell, a fill, an expiry)
 * keeps one colour on every chart and table; anything else takes the next step
 * of blue by its size over the whole range, so a filter never repaints it.
 */
import { COMPLETED, NO_REASON } from "@/lib/performance/agent-work-terms";
import { OTHER, RESULT_BANDS } from "@/lib/performance/slice";
import { END_REASON_LABEL } from "@/lib/runs/ending";
import { getThesisStatusDisplay } from "@/lib/thesis-status";

/** A token at part strength, the rest the card behind it. */
const step = (token: string, pct: number) => `color-mix(in oklab, var(--${token}) ${pct}%, var(--card))`;

const BLUE = "var(--brand-blue)", BLUE_2 = step("brand-blue", 68), BLUE_3 = step("brand-blue", 46), BLUE_4 = step("brand-blue", 30);
const GREEN = "var(--positive)", GREEN_2 = step("positive", 50);
const ORANGE = "var(--negative)", ORANGE_2 = step("negative", 68), ORANGE_3 = step("negative", 46), ORANGE_4 = step("negative", 30);
const GREY = "var(--muted-foreground)";
export const QUIET = step("muted-foreground", 48);
const FAINT = step("muted-foreground", 24);

/** The steps a chart's groups take when they have no colour of their own: four, then the rest fold into Other. */
export const RAMP = [BLUE, BLUE_2, BLUE_3, BLUE_4] as const;

/** What a fire or a review is for, in the order a chart stacks them: reviews at the bottom, then selling, then buying. */
export const ACTION_COLORS = { Review: QUIET, Sell: ORANGE, Trim: ORANGE_3, Buy: GREEN, Add: GREEN_2, "Stop watching": FAINT };
/** How a proposal stands or ended. */
export const PROPOSAL_COLORS = { Filled: GREEN, Waiting: BLUE, Expired: ORANGE, Declined: ORANGE_3, Withdrawn: QUIET };
/** What was decided on a stock: selling orange, buying green, holding and watching blue, letting go grey. */
export const DECISION_COLORS = {
  Hold: BLUE, "Keep watching": step("brand-blue", 50), Pass: GREY, "Stop watching": step("muted-foreground", 42), Sell: ORANGE, Trim: ORANGE_3, Buy: GREEN, Add: GREEN_2,
};
/** Where a closed trade's result lands (`RESULT_BANDS`), the bigger the loss or gain the stronger. */
export const BAND_COLORS = Object.fromEntries(RESULT_BANDS.map((b, i) => [b.label, b.from < 0 ? [ORANGE, step("negative", 80), step("negative", 60), step("negative", 42)][i] : [step("positive", 42), step("positive", 60), step("positive", 80), GREEN][i - 4]]));
/** Lines need colours further apart than bars do. */
const LINES = [BLUE, GREEN, ORANGE, GREY];
/** How a run ended: blue when it completed, a step of orange for each way it failed. */
export const END_COLORS = {
  [COMPLETED]: BLUE, [END_REASON_LABEL.step_limit]: ORANGE, [END_REASON_LABEL.timeout]: ORANGE_2, [END_REASON_LABEL.missing_output]: ORANGE_3,
  [END_REASON_LABEL.error]: ORANGE_4, [END_REASON_LABEL.repeat_refusal]: ORANGE_3, [NO_REASON]: ORANGE_2,
};

/**
 * Where a stock stands now, by the app's word for each status (the labels come
 * from lib/thesis-status.ts, so a renamed status keeps its colour): the passes
 * and the stops quiet, the watches blue, held green, sold orange.
 */
const statusWord = (status: string, retiredReason?: string) => getThesisStatusDisplay(status, retiredReason).label;
export const THESIS_STATUS_COLORS = {
  [statusWord("PASSED")]: QUIET, [statusWord("RETIRED", "DROPPED")]: FAINT, [statusWord("RETIRED", "REPLACED")]: BLUE_4,
  [statusWord("WATCHING")]: BLUE, [statusWord("HOLDING")]: GREEN, [statusWord("RETIRED", "SOLD")]: ORANGE,
};
/** The colours for a chart's named groups: the fixed ones when the grouping has them, else the steps of blue in order, or the line colours. */
export function colorsFor(keys: readonly string[], fixed?: Record<string, string>, lines = false): Record<string, string> {
  const out: Record<string, string> = { [OTHER]: QUIET };
  keys.forEach((k, i) => { out[k] = fixed?.[k] ?? (lines ? LINES : RAMP)[i] ?? QUIET; });
  return out;
}
