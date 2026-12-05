/**
 * Gap g-pm-on-the-card (built Dec 5, 2026): the Portfolio Manager writes its view of every trade waiting for the owner
 * as a note on that stock, its review in the stock's Activity; the write-up keeps the ranking. Each old text, then the new.
 */
export const QUEUE_NOTES_TEXT: ReadonlyArray<readonly [string, string]> = [
  [
    "A waiting trade you would not make today, you may take back yourself with withdraw_trade; your note on that stock says why, and names whose trade it was when two analysts' trades wait on it.",
    "A waiting trade you would not make today, you may take back yourself with withdraw_trade; your note on that stock says why, and names whose trade it was when two analysts' trades wait on it. On every trade still waiting, write your note on that stock with write_note: approve it or decline it, and why, against the rest of the queue. That note is your review in the stock's Activity, where the owner and its analyst read it; your write-up keeps the ranking.",
  ],
  [
    "You may also write a note on any other stock, when your view should change what the owner or its analyst does next: a waiting trade to decline, a watch that ran without us, a buy line to re-aim. Everything else stays in your write-up.",
    "Write a note on any other stock where your view should change what the owner or its analyst does next: a watch that ran without us, a buy line to re-aim. Everything else stays in your write-up.",
  ],
  [
    "- A proposal already waiting for the owner is theirs to answer: don't propose that trade again. Your view on it goes in the queue.",
    "- A proposal already waiting for the owner is theirs to answer: don't propose that trade again. Your view on it goes in your note on the stock and in the queue.",
  ],
];

const apply = (pairs: ReadonlyArray<readonly [string, string]>) => (text: string) => pairs.reduce((t, [was, is]) => t.split(was).join(is), text);

/** The Portfolio Manager's own text as it reads since g-pm-on-the-card. */
export const withQueueNotes = apply(QUEUE_NOTES_TEXT);
