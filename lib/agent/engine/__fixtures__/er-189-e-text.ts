/**
 * Dec 17, 2026 (Expert Review ER-189, PR E): the account and the trades are tool calls made before the model starts
 * (get_positions, get_trades), not the Portfolio snapshot and Waiting for the owner blocks. The old text, then the new.
 */
const swap = (text: string, pairs: ReadonlyArray<readonly [string, string]>) => pairs.reduce((t, [was, now]) => t.split(was).join(now), text);

/** The Portfolio Manager's own text since ER-189 PR E. */
export const withEr189EManager = (text: string) =>
  swap(text, [
    [
      "and Waiting for the owner every trade waiting for the owner, with its reason; the Portfolio snapshot gives the account's value, cash and sectors;",
      "and the trades read before it every trade waiting for the owner, with its reason; the account read before it gives its value, cash and sectors;",
    ],
    ["from the portfolio snapshot;", "from the account;"],
  ]);

/** The digest's own text since ER-189 PR E. */
export const withEr189EDigest = (text: string) =>
  swap(text, [["You are given the account as code wrote it: the Portfolio snapshot (its value and cash,", "You are given the account as code wrote it: the account (its value and cash,"]]);

/** The Holding refresh's own text since ER-189 PR E: the trade we're in is the stock's trades, read with get_trades. */
export const withEr189ERefresh = (text: string) =>
  swap(text, [
    ["(the trade we're in gives the playbook it was bought on and the buy's own reason)", "(its trades, in get_trades at full, give the playbook it was bought on and the buy's own reason)"],
    ["(the trade we're in says when)", "(its trades say when)"],
  ]);

/** A Market and portfolio read without the snapshot: the account is get_positions' reply. */
export const withoutSnapshot = (text: string) => text.replace(/\n\n### Portfolio snapshot\n[\s\S]*?(?=\n\n### |\n\n## |$)/, "");

/** The snapshot's text since ER-189 PR E: no week, month or year, no swing against the S&P; the dashboard header keeps the periods. */
export const withoutPeriods = (text: string) =>
  text.replace(/\nPast week: [^\n]*/, "").replace(/\n\nThe account moves about [^\n]*/, "");
