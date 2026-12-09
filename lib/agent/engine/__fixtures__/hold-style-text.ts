/**
 * The analyst's Hold Duration setting is gone (owner's yes, Dec 9, 2026):
 * its "Hold style" line, which no instruction explained, leaves the
 * analyst's rules. Each playbook's words say how long its trade is held.
 */
export const withoutHoldStyle = (text: string) => text.replace(/\n- Hold style: [^\n]*/, "");
