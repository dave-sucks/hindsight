/**
 * Change 5.7-10 (built Dec 4, 2026): the Portfolio Manager's trades go through the owner's approval switch, like every
 * run's; its text says it in the morning run's words. The old text, then the new.
 */
export const APPROVAL_SWITCH_MANAGER: ReadonlyArray<readonly [string, string]> = [
  [
    "Every one waits for the owner's approval, always.",
    "Every trade goes through the owner's approval switch: with it on, it waits for a yes.",
  ],
];

const apply = (pairs: ReadonlyArray<readonly [string, string]>) => (text: string) => pairs.reduce((t, [was, is]) => t.split(was).join(is), text);

/** The Portfolio Manager's own text as it reads since change 5.7-10. */
export const withApprovalSwitchManager = apply(APPROVAL_SWITCH_MANAGER);
