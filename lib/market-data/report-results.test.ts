const mockStored = jest.fn();
const mockTransaction = jest.fn();
jest.mock("@/lib/prisma", () => ({
  prisma: {
    reportResult: { deleteMany: (a: unknown) => ({ deleteMany: a }), createMany: (a: unknown) => ({ createMany: a }) },
    reportResultVersion: { findMany: (a: unknown) => mockStored(a), createMany: (a: unknown) => ({ versions: a }) },
    $transaction: (ops: unknown[]) => mockTransaction(ops),
  },
}));
import { CALENDAR_CAP, lastSeenBeforeReport, newVersions, readFrom, readWindow, saveWindow, windows, type ReportVersion, type StoredReportVersion } from "./report-results";
import type { EarningsReport } from "@/lib/agent/triggers/earnings";

const rep = (symbol: string, reportDate: string): EarningsReport => ({
  symbol, reportDate, hour: null, epsActual: null, epsEstimate: null, surprisePct: null, revenueActual: null, revenueEstimate: null, quarter: null, year: null,
});

describe("windows", () => {
  it("cuts a range into weeks, the last one short", () => {
    expect(windows("2026-12-01", "2026-12-16")).toEqual([
      ["2026-12-01", "2026-12-07"],
      ["2026-12-08", "2026-12-14"],
      ["2026-12-15", "2026-12-16"],
    ]);
  });
});

describe("readWindow", () => {
  it("splits a window the vendor cut off at its cap until each piece fits", async () => {
    const asked: string[] = [];
    const read = async (from: string, to: string) => {
      asked.push(`${from}..${to}`);
      // 300 reports a day: a week is cut, two days fit.
      const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
      const n = Math.min(CALENDAR_CAP, days * 300);
      return { rows: Array.from({ length: n }, (_, i) => rep(`S${i}`, from)), failed: false };
    };
    const rows = await readWindow("2026-11-02", "2026-11-08", read);
    expect(asked[0]).toBe("2026-11-02..2026-11-08");
    expect(rows!.length).toBe(7 * 300);
  });

  it("is null when a single day still comes back full", async () => {
    expect(await readWindow("2026-11-02", "2026-11-02", async () => ({ rows: Array.from({ length: CALENDAR_CAP }, (_, i) => rep(`S${i}`, "2026-11-02")), failed: false }))).toBeNull();
  });

  it("is null when any read failed, so a failed window keeps its stored rows", async () => {
    expect(await readWindow("2026-11-02", "2026-11-08", async () => ({ rows: [], failed: true }))).toBeNull();
  });
});

describe("readFrom", () => {
  it("starts a month back on the first fill, else a week before the newest stored report, never earlier than the vendor serves", () => {
    expect(readFrom("2026-12-08", null)).toBe("2026-11-08");
    expect(readFrom("2026-12-08", "2026-12-07")).toBe("2026-11-30");
    expect(readFrom("2026-12-08", "2026-10-01")).toBe("2026-11-08");
  });
});

const version = (seenAt: string, values: Partial<ReportVersion> = {}): ReportVersion => ({
  symbol: "SMMT", reportDate: "2026-12-10", seenAt, hour: "amc", epsActual: null, epsEstimate: 1, revenueActual: null, revenueEstimate: 100, quarter: 4, year: 2026, ...values,
});
// Tonight's row carries no evening of its own: newVersions stamps it.
const tonight = (values: Partial<ReportVersion> = {}) => version("", values);

describe("newVersions", () => {
  it("keeps a report the first time it is seen", () => {
    expect(newVersions([tonight()], [], "2026-12-01")).toEqual([version("2026-12-01")]);
  });

  it("adds nothing when the values are the latest version's", () => {
    expect(newVersions([tonight()], [version("2026-12-01")], "2026-12-02")).toEqual([]);
  });

  it("adds a version when an estimate changed, against the latest one and not an older one", () => {
    const stored = [version("2026-12-03", { epsEstimate: 1.1 }), version("2026-12-01")];
    expect(newVersions([tonight({ epsEstimate: 1.2 })], stored, "2026-12-04")).toEqual([version("2026-12-04", { epsEstimate: 1.2 })]);
    expect(newVersions([tonight({ epsEstimate: 1.1 })], stored, "2026-12-04")).toEqual([]);
    expect(newVersions([tonight()], stored, "2026-12-04")).toEqual([version("2026-12-04")]);
  });

  it("adds a version when the results arrive", () => {
    expect(newVersions([tonight({ epsActual: 1.3, revenueActual: 110 })], [version("2026-12-01")], "2026-12-10")).toEqual([
      version("2026-12-10", { epsActual: 1.3, revenueActual: 110 }),
    ]);
  });

  it("treats a moved report date as its own report", () => {
    expect(newVersions([tonight({ reportDate: "2026-12-11" })], [version("2026-12-01")], "2026-12-02")).toEqual([version("2026-12-02", { reportDate: "2026-12-11" })]);
  });
});

describe("saveWindow", () => {
  const report = (values: Partial<EarningsReport> = {}): EarningsReport => ({ ...rep("SMMT", "2026-12-10"), epsEstimate: 1, ...values });
  // A database double that keeps the versions each save appends.
  const kept: ReportVersion[] = [];
  beforeEach(() => {
    kept.length = 0;
    mockStored.mockReset().mockImplementation(async () => [...kept]);
    mockTransaction.mockReset().mockImplementation(async (ops: { versions?: { data: ReportVersion[]; skipDuplicates: boolean } }[]) => {
      for (const op of ops) if (op.versions) kept.push(...op.versions.data);
    });
  });

  it("writes no second version when the same evening is delivered twice", async () => {
    expect(await saveWindow("2026-12-08", "2026-12-14", [report()], "2026-12-01")).toBe(1);
    expect(await saveWindow("2026-12-08", "2026-12-14", [report()], "2026-12-01")).toBe(1);
    expect(kept.map((v) => [v.symbol, v.reportDate, v.seenAt, v.epsEstimate])).toEqual([["SMMT", "2026-12-10", "2026-12-01", 1]]);
    expect(mockStored).toHaveBeenCalledWith({ where: { reportDate: { gte: "2026-12-08", lte: "2026-12-14" } } });
  });

  it("appends a version beside the rewrite of the window, skipping one already kept for the evening", async () => {
    await saveWindow("2026-12-08", "2026-12-14", [report()], "2026-12-01");
    await saveWindow("2026-12-08", "2026-12-14", [report({ epsEstimate: 1.2 })], "2026-12-02");
    expect(kept.map((v) => [v.seenAt, v.epsEstimate])).toEqual([["2026-12-01", 1], ["2026-12-02", 1.2]]);
    const ops = mockTransaction.mock.calls[1][0];
    expect(ops).toHaveLength(3);
    expect(ops[0]).toEqual({ deleteMany: { where: { reportDate: { gte: "2026-12-08", lte: "2026-12-14" } } } });
    expect(ops[2].versions.skipDuplicates).toBe(true);
  });

  it("writes nothing on an empty reply", async () => {
    expect(await saveWindow("2026-12-08", "2026-12-14", [], "2026-12-01")).toBe(0);
    expect(mockStored).not.toHaveBeenCalled();
    expect(mockTransaction).not.toHaveBeenCalled();
  });
});

describe("lastSeenBeforeReport", () => {
  // Stored at 17:31 New York on the evening it was seen.
  const kept = (seenAt: string, values: Partial<StoredReportVersion> = {}): StoredReportVersion => ({ ...version(seenAt), storedAt: new Date(`${seenAt}T22:31:00Z`), ...values });

  it("is the latest version seen before the release with no result yet, with the moment it was stored", () => {
    const versions = [kept("2026-12-10", { epsActual: 1.3, revenueActual: 110 }), kept("2026-12-09", { epsEstimate: 1.2 }), kept("2026-12-01")];
    const last = lastSeenBeforeReport(versions, "2026-12-10");
    expect(last).toEqual(kept("2026-12-09", { epsEstimate: 1.2 }));
    expect(last!.storedAt).toEqual(new Date("2026-12-09T22:31:00Z"));
  });

  it("goes by the verified release when the vendor's date is later: released the 17th, listed for the 19th", () => {
    const listed = { reportDate: "2026-12-19" };
    const versions = [kept("2026-12-18", listed), kept("2026-12-17", listed), kept("2026-12-16", listed)];
    expect(lastSeenBeforeReport(versions, "2026-12-17")?.seenAt).toBe("2026-12-16");
  });

  it("still holds to the vendor's date when that is the earlier one", () => {
    expect(lastSeenBeforeReport([kept("2026-12-10"), kept("2026-12-09")], "2026-12-12")?.seenAt).toBe("2026-12-09");
  });

  it("never returns a version seen on the release date", () => {
    expect(lastSeenBeforeReport([kept("2026-12-09")], "2026-12-09")).toBeNull();
  });

  it("never returns a version carrying a result", () => {
    expect(lastSeenBeforeReport([kept("2026-12-09", { epsActual: 1.3 }), kept("2026-12-08", { revenueActual: 110 })], "2026-12-10")).toBeNull();
  });

  it("never returns a version stored on the release date by a run that started the evening before", () => {
    // 23:50 New York on the 9th is before the release; 00:30 on the 10th is not.
    expect(lastSeenBeforeReport([kept("2026-12-09", { storedAt: new Date("2026-12-10T04:50:00Z") })], "2026-12-10")?.seenAt).toBe("2026-12-09");
    expect(lastSeenBeforeReport([kept("2026-12-09", { storedAt: new Date("2026-12-10T05:30:00Z") })], "2026-12-10")).toBeNull();
  });

  it("refuses a release date that is not a plain day: a timestamp would sort after its own day", () => {
    expect(() => lastSeenBeforeReport([kept("2026-12-17", { reportDate: "2026-12-19" })], "2026-12-17T21:05:00Z")).toThrow("YYYY-MM-DD");
  });

  it("passes over a version with no estimate for the newest one that has any", () => {
    const versions = [kept("2026-12-09", { epsEstimate: null, revenueEstimate: null }), kept("2026-12-08")];
    expect(lastSeenBeforeReport(versions, "2026-12-10")?.seenAt).toBe("2026-12-08");
  });

  it("reads the stored day in New York in summer too", () => {
    const june = { reportDate: "2027-06-10" };
    // 23:50 New York on June 9 is 03:50 UTC on the 10th; 00:30 on the 10th is 04:30 UTC.
    expect(lastSeenBeforeReport([kept("2027-06-09", { ...june, storedAt: new Date("2027-06-10T03:50:00Z") })], "2027-06-10")?.seenAt).toBe("2027-06-09");
    expect(lastSeenBeforeReport([kept("2027-06-09", { ...june, storedAt: new Date("2027-06-10T04:30:00Z") })], "2027-06-10")).toBeNull();
  });

  it("is null when we never saw the report before it came", () => {
    expect(lastSeenBeforeReport([], "2026-12-10")).toBeNull();
  });
});
