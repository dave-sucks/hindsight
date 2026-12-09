/**
 * Expert review 1.16-7 (Dec 9, 2026): the agents' words for watching and moving. The Writer names a watching playbook
 * for a watch with no way in today, whose own lines stay looks. Each old text, then the new.
 */
export const WATCH_WORDS: ReadonlyArray<readonly [string, string]> = [
  [
    "by what the stock is doing now, and whether it meets what the playbook needs today (its \"Needs\" line), read against the stock's data and its returns. A Need about the business (its returns, its growth, its years of record) must be met to name the playbook; a Need about the chart, the market or the calendar is what its buy line waits for.",
    "by what the stock is doing now, and whether it meets what the playbook needs today (what qualifies), read against the stock's data and its returns. A need about the business (its returns, its growth, its years of record) must be met to name the playbook; a need about the chart, the market or the calendar is what its buy line waits for.",
  ],
  [
    "When the buy you want is one the stock could give you now, name the playbook whose buy that is.",
    "When the buy you want is one the stock could give you now, name the playbook whose buy that is. When you have a watching playbook and the stock fits it but gives no way in today, name the watching playbook: the stock waits there, and a look moves it onto a way's playbook when that way starts.",
  ],
  [
    "make it the buy, or say why the stock isn't buyable there.",
    "make it the buy, or say why the stock isn't buyable there. A watching playbook's own lines are looks, and stay looks.",
  ],
];

const apply = (pairs: ReadonlyArray<readonly [string, string]>) => (text: string) => pairs.reduce((t, [was, is]) => t.split(was).join(is), text);

/** The Writer's own text as it reads since 1.16-7. */
export const withWatchWords = apply(WATCH_WORDS);
