/**
 * Research age is a fact, never a verdict: the date the research was written and how many days ago. No
 * threshold, no "stale" (the owner, Dec 8: "drop it"). The playbook's look trigger is the only clock, and the
 * agent judges from the date whether what it knows is out of date for the decision at hand.
 */

import { researchAgeOf } from "./research-age";

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

describe("researchAgeOf", () => {
  it("no research has no age", () => {
    for (const at of [null, undefined]) expect(researchAgeOf(at)).toEqual({ daysOld: null, lastWrittenAt: null });
  });

  it("research has its date and its whole days, and nothing else", () => {
    const at = daysAgo(32);
    expect(researchAgeOf(at)).toEqual({ daysOld: 32, lastWrittenAt: at.toISOString() });
    expect(Object.keys(researchAgeOf(daysAgo(3))).sort()).toEqual(["daysOld", "lastWrittenAt"]);
  });
});
