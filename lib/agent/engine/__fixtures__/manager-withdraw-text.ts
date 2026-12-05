/**
 * Change 5.7-7 (built Dec 5, 2026): the Portfolio Manager may take back a waiting trade it would not make today
 * (withdraw_trade, the tool the morning and trigger runs have). Each old text, then the new.
 */
export const MANAGER_WITHDRAW_TEXT: ReadonlyArray<readonly [string, string]> = [
  [
    "A waiting sale whose own analyst no longer backs it, in its latest note or rating, is one to decline.",
    "A waiting sale whose own analyst no longer backs it, in its latest note or rating, is one to decline. A waiting trade you would not make today, you may take back yourself with withdraw_trade; your note on that stock says why, and names whose trade it was when two analysts' trades wait on it.",
  ],
  [
    "- **What I did**: each proposal, note and research request from this run, and why.",
    "- **What I did**: each proposal, withdrawal, note and research request from this run, and why.",
  ],
];

const apply = (pairs: ReadonlyArray<readonly [string, string]>) => (text: string) => pairs.reduce((t, [was, is]) => t.split(was).join(is), text);

/** The Portfolio Manager's own text as it reads since change 5.7-7. */
export const withManagerWithdraw = apply(MANAGER_WITHDRAW_TEXT);
