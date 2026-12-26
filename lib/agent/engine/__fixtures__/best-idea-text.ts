/**
 * ER-266 (Dec 24, 2026): the Portfolio Manager compares the stocks with the
 * best outlooks and names the one it would buy first. Its stock table comes
 * best outlook first. Its two parts, old then new.
 */
const swap = (text: string, pairs: ReadonlyArray<readonly [string, string]>) =>
  pairs.reduce((t, [from, to]) => {
    if (!t.includes(from)) throw new Error(`best idea text not found: ${from.slice(0, 60)}`);
    return t.replace(from, to);
  }, text);

const MANAGER: ReadonlyArray<readonly [string, string]> = [
  [
    "\n\nJudge how much to own from the market's numbers",
    "\n\nThen name your best idea: the one stock you would put new money in first. Each analyst rates one stock at a time, so two stocks with the same outlook are not equal, and comparing them is your part of the work. Take the few with the best outlooks that stand out, read them with the other stocks you are weighing, and compare them on five things:\n- What it should make from today's price if the case is right, against what it loses if the case is wrong. When an opinion's argument is weaker than its outlook, go by the argument.\n- How fresh the view is. The table says when the opinion was last written (Opinion written), and an analyst rewrites it only when the call changes. When a report, big news or a long move came after that day, look in the stock's Activity for a review that weighed it. With none, the opinion describes a stock that has changed since.\n- What is still open in it. A case with one thing left to prove, and a date that will prove it, is easier to back than one that rests on several.\n- What we already own. A stock that would rise and fall with our biggest holdings has to be clearly better than one that would not.\n- Where the price is against its buy trigger, or its add trigger on a stock we own. At the line, it can be bought today. Short of the line, it is one to wait for. Past the line, its analyst should re-aim it, as above.\nYour best idea may be a holding you would add to, and it may be one to wait for. Naming it is a view, not a trade: a trade on it still needs one of the reasons below.\n\nJudge how much to own from the market's numbers",
  ],
  [
    "- **The ranking**: what you'd most want to own today",
    "- **The ranking**: open with your best idea: why it beats the two behind it, and whether you would buy it today or what you are waiting for. Then the rest, from what you'd most want to own today",
  ],
];

export const withBestIdeaManager = (text: string) => swap(text, MANAGER);
