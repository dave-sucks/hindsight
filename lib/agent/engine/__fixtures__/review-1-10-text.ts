/**
 * Expert review 1.10, the book (built Dec 4, 2026): the base breakout buys
 * once the market has turned up (1.10-6), the momentum flag buys a leader on
 * the turn at half (1.10-7), and the Portfolio Manager says how invested it
 * would be and acts on the gap (1.10-3). Each old text, then the new.
 */
export const REVIEW_110_PLAYBOOKS: ReadonlyArray<readonly [string, string]> = [
  [
    "A risk-on market: breakouts fail most in a cautious one",
    "The market in an uptrend: the S&P over its 50-day, or turned up (its first close back over its 20-day since its low); breakouts fail most in a falling market",
  ],
  [
    "is bought on the market's turn up, at the size place_trade gives a cautious market, without waiting for risk-on",
    "is bought on the market's turn up (its first close back over its 20-day since its low) at half, without waiting for risk-on",
  ],
];

export const REVIEW_110_MANAGER: ReadonlyArray<readonly [string, string]> = [
  ["or a rise in the S&P woke this run, read next", "or a rise in the S&P or its turn up woke this run, read next"],
  [
    "\n\nHow: place_trade buys a stock we watch,",
    "\n\nYour write-up says how much of the account you would have in stocks in this market, and the most you would keep in its biggest bet. When the account is far from either, your proposals close the gap: the best-ranked ready watch outside that bet, or a trim of the weakest stock in it. If you leave a gap, the write-up says why.\n\nHow: place_trade buys a stock we watch,",
  ],
  [
    "- **Where the money is**: the bets the account is making, in plain words, and which stocks are really one bet.",
    "- **Where the money is**: the bets the account is making and their share of it, in plain words; then how much of the account you would have in stocks in this market, and the most you would keep in the biggest bet, each with why. Investors who do this well are mostly in cash in a correction and buy back in steps after the turn; a bet that grew past what it was meant to be is trimmed.",
  ],
];

const apply = (pairs: ReadonlyArray<readonly [string, string]>) => (text: string) => pairs.reduce((t, [was, is]) => t.split(was).join(is), text);

/** A playbook's text as it reads since 1.10. */
export const withReview110Playbooks = apply(REVIEW_110_PLAYBOOKS);
/** The Portfolio Manager's own text as it reads since 1.10. */
export const withReview110Manager = apply(REVIEW_110_MANAGER);
