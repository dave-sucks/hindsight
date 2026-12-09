/**
 * The playbooks review, words (Dec 9, 2026): the Writer names the playbook whose setup is forming, and a Review is
 * called a Review, never a look. Each old text, then the new.
 */
export const REVIEW_WORDS: ReadonlyArray<readonly [string, string]> = [
  [
    "When the buy you want is one the stock could give you now, name the playbook whose buy that is. When you have a watching playbook and the stock fits it but gives no buy today, name the watching playbook: the stock waits there, and when one of its Review triggers finds a buy starting, that run moves it onto the playbook whose buy it is.",
    "Name the playbook whose setup is forming on the chart today, even when its buy is still ahead; a broader one when no single setup is forming, or two could.",
  ],
  [
    "a look-again on the save (the day after the next report, or the day after the event date you give), or a look at the price you'd look again, added after the save.",
    "a Review on the save (the day after the next report, or the day after the event date you give), or a Review at the price you'd look again, added after the save.",
  ],
  [
    "(a look around the earnings report only where the account has none, a price you'd look again at)",
    "(a Review around the earnings report only where the account has none, a price you'd look again at)",
  ],
  [
    "never a second look, because the account's report looks, when it has them,",
    "never a second Review, because the account's report Reviews, when it has them,",
  ],
];

/** The Writer's and the research rules' text as they read since the review. */
export const withReviewWords = (text: string) => REVIEW_WORDS.reduce((t, [was, is]) => t.split(was).join(is), text);
