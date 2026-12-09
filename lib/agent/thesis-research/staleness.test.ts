/**
 * staleness.test.ts — research age is the playbook's (g-horizons, Dec 4,
 * 2026). Each playbook says how old its research may get
 * (`researchAgeDays`, setups.ts); a stock with no playbook uses
 * NO_PLAYBOOK_RESEARCH_AGE_DAYS; a stock we don't own is capped at
 * WATCHLIST_STALE_DAYS_CAP on top. The horizon label that used to set it is
 * retired.
 */

import { SETUPS, NO_PLAYBOOK_RESEARCH_AGE_DAYS, researchAgeDays } from "@/lib/agent/knowledge/setups";
import { WATCHLIST_STALE_DAYS_CAP, classifyResearchAge, formatResearchAge } from "./staleness";

const ONE_DAY_MS = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * ONE_DAY_MS);

describe("classifyResearchAge", () => {
  it("no research is missing, with no threshold", () => {
    for (const at of [null, undefined]) {
      expect(classifyResearchAge(at, "COMPOUNDER_ACCUMULATION")).toEqual({ daysOld: null, freshness: "missing", lastWrittenAt: null, thresholdDays: null });
    }
  });

  it("each playbook's own number is its threshold on a holding: fresh on the day, stale the day after", () => {
    for (const s of SETUPS) {
      const n = researchAgeDays(s);
      expect({ id: s.id, on: classifyResearchAge(daysAgo(n), s.id, "HOLDING") }).toMatchObject({ id: s.id, on: { freshness: "fresh", thresholdDays: n } });
      expect({ id: s.id, after: classifyResearchAge(daysAgo(n + 1), s.id, "HOLDING").freshness }).toEqual({ id: s.id, after: "stale" });
    }
  });

  it("the numbers are each playbook's watch clock trigger: weekly on the trading playbooks, monthly on a compounder; the before-an-event playbook has none (its looks are dated), so the default", () => {
    expect(Object.fromEntries(SETUPS.map((s) => [s.id, researchAgeDays(s)]))).toEqual({
      BASE_BREAKOUT: 7,
      MOMENTUM_FLAG: 7,
      EPISODIC_PIVOT: 7,
      PEAD: 7,
      MA_PULLBACK: 7,
      PRE_CATALYST: 30,
      COMPOUNDER_ACCUMULATION: 30,
      SECTOR_SELLOFF_LEADER: 7,
    });
  });

  it("a stock with no playbook, or one that no longer exists, uses the default", () => {
    expect(NO_PLAYBOOK_RESEARCH_AGE_DAYS).toBe(30);
    for (const id of [null, undefined, "NONE", "NOT_A_PLAYBOOK"]) {
      expect(classifyResearchAge(daysAgo(30), id, "HOLDING")).toMatchObject({ freshness: "fresh", thresholdDays: 30 });
      expect(classifyResearchAge(daysAgo(31), id, "HOLDING").freshness).toBe("stale");
    }
  });

  it("a stock we don't own is capped at 35 days: no playbook's clock is that slow now, so the cap holds only a stock with no playbook", () => {
    expect(WATCHLIST_STALE_DAYS_CAP).toBe(35);
    expect(classifyResearchAge(daysAgo(31), "COMPOUNDER_ACCUMULATION", "WATCHING")).toMatchObject({ freshness: "stale", thresholdDays: 30 });
    expect(classifyResearchAge(daysAgo(29), "COMPOUNDER_ACCUMULATION", "HOLDING")).toMatchObject({ freshness: "fresh", thresholdDays: 30 });
    // The cap never loosens a tighter playbook.
    expect(classifyResearchAge(daysAgo(8), "PEAD", "WATCHING")).toMatchObject({ freshness: "stale", thresholdDays: 7 });
  });

  it("with no status given, the playbook's number alone", () => {
    expect(classifyResearchAge(daysAgo(60), "COMPOUNDER_ACCUMULATION").thresholdDays).toBe(30);
  });

  it("writes the time the research was written", () => {
    const at = daysAgo(3);
    expect(classifyResearchAge(at, "PEAD").lastWrittenAt).toBe(at.toISOString());
  });
});

describe("formatResearchAge", () => {
  it("says the age against the threshold", () => {
    expect(formatResearchAge(classifyResearchAge(daysAgo(3), "PRE_CATALYST"))).toBe("fresh (3d / 30d)");
    expect(formatResearchAge(classifyResearchAge(daysAgo(32), "PEAD", "HOLDING"))).toBe("stale (32d / 7d)");
    expect(formatResearchAge(classifyResearchAge(null))).toBe("missing");
  });
});
