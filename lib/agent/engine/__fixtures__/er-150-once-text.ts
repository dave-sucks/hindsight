/**
 * ER-150, PR 5 (2026-12-11): each fact once a run. The portfolio snapshot says the account's own lines and its
 * exposure, no holding's line and no waiting trade: a holding is its row in the stock table, a waiting trade its line
 * under "Waiting for the owner" (`waiting_trades`, for the Portfolio Manager and the Portfolio Digest). Their texts,
 * and the Market Reviewer's, say where each now is.
 */
const swapAll = (what: string, swaps: ReadonlyArray<readonly [string, string]>) => (text: string) =>
  swaps.reduce((t, [was, is]) => {
    if (!t.includes(was)) throw new Error(`er-150-once-text (${what}): not found: ${was.slice(0, 60)}`);
    return t.split(was).join(is);
  }, text);

/** The snapshot's text without its holdings and its waiting trades. */
export const withOneSnapshot = (text: string): string =>
  text
    .replace(/Holdings(?: \(\d+\)[^\n]*:\n(?:- [^\n]*\n)*|: none\.\n)\n/, "")
    .replace(/\n\nWaiting for the owner's approval(?:: nothing\.|[^\n]*:(?:\n- [^\n]*)*)/, "");

export const withOnceManager = swapAll("manager", [
  [
    "The Portfolio snapshot and the stock table in your first message list every stock we own and every stock we watch and every trade waiting for the owner; above the table are the analysts, each one's room, sizes and playbooks.",
    "The stock table in your first message lists every stock we own and every stock we watch, and Waiting for the owner every trade waiting for the owner, with its reason; the Portfolio snapshot gives the account's value, cash and sectors; the analysts, each one's room, sizes and playbooks, are in the read before your first message.",
  ],
]);

export const withOnceReviewer = swapAll("reviewer", [
  ['A proposal under "Waiting for the owner\'s approval" is the owner\'s call:', 'A trade waiting for the owner (the stock table\'s "Waiting for you") is the owner\'s call:'],
]);

export const withOnceDigest = swapAll("digest", [
  [
    "You are given the account as code wrote it: its value and cash, the day's change and the change since the owner started, every holding with its price, its move that day and since it was bought, the day's buys and sells, and the proposals waiting for the owner's approval, each with its reason.",
    "You are given the account as code wrote it: the Portfolio snapshot (its value and cash, the day's change and the change since the owner started, its sectors, the day's buys and sells), the stock table (every holding with its price, its move that day, its weight and since it was bought), and the trades waiting for the owner, each with its reason.",
  ],
  ["For each: what it would do, and the reason it was proposed, as the snapshot gives it.", "For each: what it would do, and the reason it was proposed, as its line gives it."],
  ["Name stocks by their ticker, as the snapshot does;", "Name stocks by their ticker, as what you were given does;"],
]);
