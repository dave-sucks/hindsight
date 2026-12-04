/**
 * The report days from a company's results 8-Ks, and the move on each
 * (expert review 4.4-2). CRWD's 8-Ks with item 2.02 as EDGAR listed them on
 * 2026-12-04, with the minute SEC accepted each.
 */
import { reportDays, reportMove, resultsFilings } from "./report-moves";
import type { DailyBar } from "./price-structure";

const CRWD = [
  "2026-11-23T11:04:51.000Z",
  "2026-08-26T20:07:02.000Z",
  "2026-06-03T20:06:20.000Z",
  "2026-03-03T21:06:26.000Z",
  "2025-12-02T21:11:13.000Z",
  "2025-08-27T20:11:24.000Z",
  "2025-06-03T20:06:56.000Z",
  // Filed with a restructuring (items 2.02, 2.05, 7.01): a preliminary, four weeks before the quarter's report.
  "2025-05-07T10:03:11.000Z",
  "2025-03-04T21:11:41.000Z",
].map((acceptedAt) => ({ acceptedAt }));

describe("the report days", () => {
  const days = reportDays(CRWD);

  it("are one per quarter, newest first: the preliminary filing four weeks before a report is not one", () => {
    expect(days.map((d) => d.reportDate)).toEqual(["2026-11-23", "2026-08-26", "2026-06-03", "2026-03-03", "2025-12-02", "2025-08-27", "2025-06-03", "2025-03-04"]);
  });

  it("before the open trades that day; after the close trades the next session", () => {
    expect(days[0]).toEqual({ reportDate: "2026-11-23", hour: "bmo", tradedOn: "2026-11-23" });
    // Dec 2, 2025 after the close (4:11 PM ET): traded Dec 3.
    expect(days[4]).toEqual({ reportDate: "2025-12-02", hour: "amc", tradedOn: "2025-12-03" });
  });

  it("a filing in the session is traded that day", () => {
    expect(reportDays([{ acceptedAt: "2026-05-06T15:00:00Z" }])[0]).toEqual({ reportDate: "2026-05-06", hour: "dmh", tradedOn: "2026-05-06" });
  });

  it("an after-the-close filing on a Friday is traded the Monday", () => {
    expect(reportDays([{ acceptedAt: "2026-11-20T21:30:00Z" }])[0].tradedOn).toBe("2026-11-23");
  });

  it("of two filings in one quarter, the one on the calendar's report date wins; with none, the later", () => {
    const pair = [{ acceptedAt: "2026-10-14T20:30:00Z" }, { acceptedAt: "2026-09-30T10:45:00Z" }];
    expect(reportDays(pair, "2026-09-30").map((d) => d.reportDate)).toEqual(["2026-09-30"]);
    expect(reportDays(pair).map((d) => d.reportDate)).toEqual(["2026-10-14"]);
    // The calendar's date names only the latest quarter: CRWD's 2025 preliminary still gives way to the report.
    expect(reportDays(CRWD, "2026-11-23")).toEqual(days);
  });
});

describe("the results filings in EDGAR's recent index", () => {
  it("are the 8-Ks whose items column carries 2.02, read as EDGAR writes it (\"2.02,9.01\")", () => {
    const recent = {
      form: ["8-K", "8-K", "10-Q", "8-K/A", "8-K", "8-K"],
      items: ["2.02,9.01", "5.02", "", "2.02", "7.01, 2.02", "2.02"],
      acceptanceDateTime: ["2026-11-23T11:04:51.000Z", "2026-11-01T20:00:00.000Z", "2026-11-25T20:00:00.000Z", "2026-11-24T20:00:00.000Z", "2026-08-26T20:07:02.000Z", ""],
    };
    expect(resultsFilings(recent)).toEqual([{ acceptedAt: "2026-11-23T11:04:51.000Z" }, { acceptedAt: "2026-08-26T20:07:02.000Z" }]);
    expect(resultsFilings({})).toEqual([]);
  });
});

describe("the move on a report day", () => {
  const bar = (date: string, open: number, close: number, volume: number): DailyBar => ({ date, open, high: Math.max(open, close), low: Math.min(open, close), close, volume });
  const quiet = Array.from({ length: 20 }, (_, i) => bar(`2026-10-${String(i + 1).padStart(2, "0")}`, 100, 100, 1_000_000));

  it("is the gap at the open and the close against the prior close, and the volume against the 20 sessions before", () => {
    expect(reportMove([...quiet, bar("2026-10-21", 94, 91.5, 4_200_000)], "2026-10-21")).toEqual({ gapPct: -6, closePct: -8.5, volumeVsNormal: 4.2 });
  });

  it("says nothing of the volume with fewer than 20 sessions before it", () => {
    expect(reportMove([...quiet.slice(-5), bar("2026-10-21", 103, 105, 2_000_000)], "2026-10-21")).toEqual({ gapPct: 3, closePct: 5, volumeVsNormal: null });
  });

  it("is null when the bars don't hold the day", () => {
    expect(reportMove(quiet, "2026-11-02")).toBeNull();
    expect(reportMove(quiet, quiet[0].date)).toBeNull();
  });
});
