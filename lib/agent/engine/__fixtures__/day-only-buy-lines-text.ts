/**
 * g-day-only-buy-lines (built Dec 5, 2026): a buy on a report goes on a line the report day drew, never a % move
 * from yesterday's close, which every close moves (DOCU, Dec 4). The Writer's text after the save. Old, new.
 */
const AFTER_THE_SAVE = "each with your reason. If they fit, say so in one line.";

export const DAY_ONLY_BUY_LINES: ReadonlyArray<readonly [string, string]> = [
  [
    AFTER_THE_SAVE,
    `${AFTER_THE_SAVE}\n\nA buy on a report goes on a line the report day drew: its middle, as Post-earnings drift prices it, or the gap day's high, as Episodic pivot / earnings gap prices it. That line stays where the report put it while the stock shows whether the report holds. A % move from yesterday's close is a new price after every close, so as a buy it waits for one day's move rather than for the report to hold.`,
  ],
];

/** The Writer's own text as it reads since g-day-only-buy-lines. */
export const withDayOnlyBuyLines = (text: string) => DAY_ONLY_BUY_LINES.reduce((t, [was, is]) => t.split(was).join(is), text);
