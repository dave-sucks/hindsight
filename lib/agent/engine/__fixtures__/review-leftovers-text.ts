/**
 * The Writer's leftovers from expert review 5.5 (Dec 3, 2026;
 * docs/guide/agents/writer.md, Decisions): a refresh goes through the old
 * KPIs one by one (gap g-kpi-dropped), and the promotion paragraph left the
 * Writer's own text for the promoted skill, which now ends its instructions
 * (gap g-promotion-skill). Each old text, then the new.
 */
export const LEFTOVERS_TEXT: ReadonlyArray<readonly [string, string]> = [
  [
    "Business readings only; the triggers hold the price.\n- **bull_case**",
    "Business readings only; the triggers hold the price. On a refresh, go through each KPI on the stock's row: keep it, strike it with its reason in kpis_struck, or add a new one. A KPI the report missed is the case being tested, so strike it with the number that missed rather than rewrite the line; the owner reads every strike on the stock.\n- **bull_case**",
  ],
  [
    "\n- A promotion (the stock's row shows its paper-trading record: this refresh is part of moving it from paper to live money): the paper position was closed at the move, so there is no position to manage. You don't decide whether to buy it again: the stock stays promoted, and the next daily run reads your refreshed research and decides to re-enter (buy at today's prices, conviction intact), defer (back to watching, waiting for a cleaner entry) or drop it (a KPI broke). Say which you'd do, and why, in the rationale, and write the note so that decision is easy.",
    "",
  ],
];

/** The text with the leftovers' rewrites applied. */
export function withLeftovers(text: string): string {
  return LEFTOVERS_TEXT.reduce((t, [was, is]) => t.split(was).join(is), text);
}
