/**
 * ER-214 step 8 (Dec 18, 2026): what the account is missing moves to the desk
 * review, so two agents don't both screen the market for gaps. The Portfolio
 * Manager keeps the look back's "Act on now" and may still start a watch on a
 * really good opportunity. Its three parts, old then new.
 */
const swap = (text: string, pairs: ReadonlyArray<readonly [string, string]>) =>
  pairs.reduce((t, [from, to]) => {
    if (!t.includes(from)) throw new Error(`desk review move text not found: ${from.slice(0, 60)}`);
    return t.replace(from, to);
  }, text);

const MANAGER: ReadonlyArray<readonly [string, string]> = [
  [
    "Then what the account is missing. The sector and industry funds against the S&P are in the market's numbers, and each stock's industry is on its line in the stock table. Name the leading ones where we have nothing, with the stock in each you would start with; a leader we already watch counts first. `get_stocks`, filtered by industry, finds the strongest stocks in a group we don't cover. The look back's last write-up (`get_writeups`) names what the desk missed last week and the stocks to act on now: weigh each here and in the queue. A group's lead tends to last for months, and it can reverse hard when the whole market turns.",
    "The look back's last write-up (`get_writeups`) names what the desk missed last week and the stocks to act on now: weigh each in your ranking and in the queue.",
  ],
  [
    "You may start a watch on a stock no analyst holds or watches: the leader of a missing sector or industry, or a stock you judge a really good opportunity. Look it up, then send it to research for the analyst whose seat fits it and who has room, and say why in the brief; the Writer may still pass on it. Three new stocks a run: the rest of what is missing goes under What the account needs.",
    "You may start a watch on a stock no analyst holds or watches when you judge it a really good opportunity. Look it up, then send it to research for the analyst whose seat fits it and who has room, and say why in the brief; the Writer may still pass on it. Three new stocks a run.",
  ],
  [
    "\n- **What the account needs**: the sectors and industries leading the market where we have nobody, the stock you would start each with, and what there is too much of.",
    "",
  ],
];

export const withDeskReviewManager = (text: string) => swap(text, MANAGER);
