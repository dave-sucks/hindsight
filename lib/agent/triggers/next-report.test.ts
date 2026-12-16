/**
 * A Review after the next report: written the day after a report, it waits for the next one; and after a report a
 * trigger fires once per report, as a heads-up does. Pure.
 */
import { conditionHolds, shouldFire, type EvaluationContext } from "./evaluate";
import { reportFiredFor } from "./condition/read";
import { waitsForTheNextReport } from "./next-report";
import type { EarningsReport } from "./earnings";
import type { Trigger } from "./types";

const report = (reportDate: string, partial: Partial<EarningsReport> = {}): EarningsReport => ({
  symbol: "ORCL",
  reportDate,
  hour: "amc",
  epsActual: 2.1,
  epsEstimate: 2,
  surprisePct: 5,
  revenueActual: null,
  revenueEstimate: null,
  quarter: 2,
  year: 2027,
  ...partial,
});
// Monday Dec 14 after the close: Tuesday Dec 15 traded it (day 0), Wednesday Dec 16 is day 1.
const DEC = report("2026-12-14");
// Wednesday Mar 10 after the close: Thursday Mar 11 traded it.
const MAR = report("2027-03-10");
const at = (iso: string, earnings: EarningsReport | null): EvaluationContext => ({
  thesis: { createdAt: new Date("2026-12-16T15:00:00Z"), lastReviewedAt: null },
  now: new Date(iso),
  earnings,
});
const review = (partial: Partial<Trigger> = {}): Trigger => ({
  id: "look",
  action: "REVIEW",
  predicate: { watch: "report", is: "after", value: 1 },
  rationale: "Read the guide on the next report.",
  ...partial,
});

describe("a Review after the next report", () => {
  it("written the day after a report, it does not hold for that report and holds for the next", () => {
    const saved = waitsForTheNextReport(review(), DEC, new Date("2026-12-16T15:00:00Z"));
    expect(saved.firedReports).toEqual(["2026-12-14"]);
    expect(conditionHolds(saved, at("2026-12-16T15:00:00Z", DEC))).toBe(false);
    expect(shouldFire(saved, at("2026-12-16T15:00:00Z", DEC)).fires).toBe(false);
    expect(conditionHolds(saved, at("2027-03-11T15:00:00Z", MAR))).toBe(true);
    expect(shouldFire(saved, at("2027-03-11T15:00:00Z", MAR)).fires).toBe(true);
  });

  it("without it, the same Review holds at once for the report just read", () => {
    expect(shouldFire(review(), at("2026-12-16T15:00:00Z", DEC)).fires).toBe(true);
  });

  it("written when the last report no longer counts, or none is out, it is left as it is", () => {
    const t = review();
    expect(waitsForTheNextReport(t, DEC, new Date("2027-01-20T15:00:00Z"))).toBe(t);
    expect(waitsForTheNextReport(t, { ...MAR, epsActual: null }, new Date("2027-03-11T15:00:00Z"))).toBe(t);
    expect(waitsForTheNextReport(t, null, new Date("2026-12-16T15:00:00Z"))).toBe(t);
  });

  it("a Review on another measure is left as it is", () => {
    const t = review({ predicate: { watch: "price", is: "below", value: 140 } });
    expect(waitsForTheNextReport(t, DEC, new Date("2026-12-16T15:00:00Z"))).toBe(t);
  });
});

describe("after a report, once per report", () => {
  it("a trigger that fired since the report traded does not hold for it again, and holds for the next", () => {
    const fired = review({ lastFiredAt: "2026-12-15T15:05:00Z" });
    expect(shouldFire(fired, at("2026-12-16T15:00:00Z", DEC)).fires).toBe(false);
    expect(shouldFire(fired, at("2027-03-11T15:00:00Z", MAR))).toEqual({ fires: true, reason: "match" });
  });

  it("one that remembers the report does not hold for it, whatever its fired state", () => {
    expect(shouldFire(review({ firedReports: ["2026-12-14"] }), at("2026-12-15T15:00:00Z", DEC)).fires).toBe(false);
  });

  it("a fire remembers the report it fired for: the last one after it, the next one before it", () => {
    expect(reportFiredFor({ watch: "report", is: "after", value: 1 }, at("2026-12-16T15:00:00Z", DEC))).toBe("2026-12-14");
    const ahead = { ...at("2027-03-08T15:00:00Z", null), upcomingEarnings: { ...MAR, epsActual: null } };
    expect(reportFiredFor({ watch: "report", is: "before", value: 3 }, ahead)).toBe("2027-03-10");
    expect(reportFiredFor({ watch: "price", is: "below", value: 140 }, at("2026-12-16T15:00:00Z", DEC))).toBeNull();
  });
});
