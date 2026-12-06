/**
 * Expert review F1 (Dec 6, 2026), "each fact once": the other analysts reach the Holding refresh in brief (what each
 * owns and its playbooks, a line each), so its own text says so. Each old text, then the new.
 */
export const F1_HOLDING_REFRESH: ReadonlyArray<readonly [string, string]> = [
  ["(the other analysts are listed with their strategies and playbooks)", "(the other analysts are listed, each with what it owns and its playbooks)"],
];

/** The Holding refresh's own text as it reads since expert review F1. */
export const withF1HoldingRefresh = (text: string) => F1_HOLDING_REFRESH.reduce((t, [was, is]) => t.split(was).join(is), text);
