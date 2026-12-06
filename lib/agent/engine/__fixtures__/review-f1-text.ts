/**
 * Expert review F1 (Dec 6, 2026), "each fact once": the other analysts reach the Holding refresh in brief (what each
 * owns and its playbooks, a line each), so its own text says so. Each old text, then the new.
 */
export const F1_HOLDING_REFRESH: ReadonlyArray<readonly [string, string]> = [
  ["(the other analysts are listed with their strategies and playbooks)", "(the other analysts are listed, each with what it owns and its playbooks)"],
];

/** The Holding refresh's own text as it reads since expert review F1. */
export const withF1HoldingRefresh = (text: string) => F1_HOLDING_REFRESH.reduce((t, [was, is]) => t.split(was).join(is), text);

/**
 * The facts in the app's words (expert review F1-22, F1-23): a playbook is named name-first with its id after
 * ("Base breakout (BASE_BREAKOUT)"), and its text says the book's terms in plain words.
 */
const F1_PLAYBOOK_TITLES: ReadonlyArray<readonly [string, string]> = [
  ["BASE_BREAKOUT", "Base breakout"],
  ["MOMENTUM_FLAG", "Momentum-leader flag"],
  ["EPISODIC_PIVOT", "Episodic pivot / earnings gap"],
  ["PEAD", "Post-earnings drift"],
  ["MA_PULLBACK", "Pullback to a rising moving average"],
  ["PRE_CATALYST", "Pre-catalyst run-up (PDUFA and dated binaries)"],
  ["COMPOUNDER_ACCUMULATION", "Compounder accumulation"],
  ["SECTOR_SELLOFF_LEADER", "Leader after a sector sell-off"],
];

export const F1_PLAYBOOK_WORDS: ReadonlyArray<readonly [string, string]> = [
  ...F1_PLAYBOOK_TITLES.map(([id, name]) => [`${id} — ${name}`, `${name} (${id})`] as const),
  [
    "Trend Template passes (price above a rising 150- and 200-day, the 50-day above both, within 25% of the 52-week high, 30%+ off the low, beating SPY)",
    "A long uptrend: the price above its rising 150- and 200-day averages, the 50-day above both, within 25% of the 52-week high, 30% or more off the 52-week low, and beating the S&P",
  ],
  ["A Stage 2 stock that has moved sideways", "A stock in a long uptrend that has moved sideways"],
  ["The pullback comes on below-average volume (healthy), not above (distribution)", "The pullback comes on below-average volume, not above: heavy volume on the way down is big holders selling"],
  ["sell 1 ATR under that average", "sell a normal day's move (1 ATR) under that average"],
  ["at least 1 ATR under the buy", "at least a normal day's move (1 ATR) under the buy"],
  ["1 ATR under the average bought, or under the buy if that is lower.", "A normal day's move (1 ATR) under the average bought, or under the buy if that is lower."],
  // The second read (Dec 6): the long uptrend says each of the eight checks chart.trendTemplate.pass makes.
  [
    "A long uptrend: the price above its rising 150- and 200-day averages, the 50-day above both, within 25% of the 52-week high, 30% or more off the 52-week low, and beating the S&P",
    "A long uptrend: the price above its 50-day average, the 50-day above the 150-day, the 150-day above the 200-day and the 200-day higher than 20 sessions ago, within 25% of the 52-week high, 30% or more off the 52-week low, and ahead of the S&P over both 3 and 6 months",
  ],
];

/** A text that names or quotes a playbook, as it reads since expert review F1. */
export const withF1PlaybookWords = (text: string) => F1_PLAYBOOK_WORDS.reduce((t, [was, is]) => t.split(was).join(is), text);

/** A stock's situations by their names, never their codes (expert review F1-22): "SALE_FIRED — possible sell" reads "Possible sell". */
export const withF1Situations = (text: string) =>
  text
    .replace(/(The situations \$[A-Z.]+ is in) \([A-Z_, ]+\)(, and what each asks:)/, "$1$2")
    .replace(/^[A-Z_]+ — ([a-zA-Z])([^\n]*)$/gm, (_m, first: string, rest: string) => `${first.toUpperCase()}${rest}`);
