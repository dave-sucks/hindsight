/**
 * The market's turn up after a fall (expert review 1.10-5): the S&P's first
 * close back over its 20-day average after closing a given % or more under
 * its 52-week high. Traders buy the turn, not the fall: on SPY's closes from
 * 2017 this rule fired 11 times at 8%, higher 60 days later 7 of 10 times
 * (+6.6% on average), and fell 5% more first 4 times (the review counted 12,
 * 8 of 11 higher).
 *
 * A fall starts on the first close that far under the highest close of the
 * year before it, and ends when the S&P closes back within 2% of that high.
 * The turn is the first close over the 20-day after the fall's lowest close
 * so far; it comes once per fall, so a new low after it (2022) is not a new
 * turn until the market has made its high back. Pure: SPY's daily closes,
 * oldest first, today's last.
 */

/**
 * The closes the turn reads: a year for the first day's high, then a year it
 * walks day by day. A fall still under way when the walk starts is taken as
 * starting there, so a short walk would make every cross of the 20-day inside
 * one fall a turn: with fewer closes the turn is not read.
 */
export const TURN_CLOSES = 504;

const YEAR = 252;
const AVERAGE = 20;
/** Within this % of the high, the fall is over. */
const RECOVERED = 2;

/** True when the last of `closes` (today's) is the S&P's first close over its 20-day average since the low of a fall of `fallPct` or more. */
export function marketTurned(closes: readonly number[], fallPct: number): boolean {
  const last = closes.length - 1;
  if (closes.length < TURN_CLOSES) return false;
  const average = (i: number) => (i < AVERAGE - 1 ? null : closes.slice(i - AVERAGE + 1, i + 1).reduce((a, b) => a + b, 0) / AVERAGE);
  let falling = false;
  let armed = false;
  let low = 0;
  let turnedToday = false;
  // Start a year in, so each day's high is a year's.
  for (let i = YEAR; i <= last; i++) {
    const high = Math.max(...closes.slice(Math.max(0, i - YEAR + 1), i + 1));
    const under = (closes[i] / high - 1) * 100;
    if (!falling && under <= -fallPct) {
      falling = true;
      armed = true;
      low = i;
    }
    if (falling && closes[i] < closes[low]) low = i;
    if (falling && under > -RECOVERED) {
      falling = false;
      armed = false;
    }
    turnedToday = false;
    if (falling && armed && i > low) {
      const now = average(i);
      const before = average(i - 1);
      if (now != null && before != null && closes[i] > now && closes[i - 1] <= before) {
        armed = false;
        turnedToday = true;
      }
    }
  }
  return turnedToday;
}
